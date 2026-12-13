import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

const blockedIps = new BlockList();
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
// Deny non-global/special-purpose ranges from IANA's IPv4/IPv6 registries.
// Recheck these registries during security reviews because the assignments change.
for (const [subnet, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
]) blockedIps.addSubnet(subnet, prefix, "ipv4");
for (const [subnet, prefix] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64],
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20], ["5f00::", 16], ["fc00::", 7],
  ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
]) blockedIps.addSubnet(subnet, prefix, "ipv6");

export function decodeWebhookEncryptionKey(value) {
  if (typeof value !== "string") throw new TypeError("WEBHOOK_ENCRYPTION_KEY must be base64 for exactly 32 random bytes.");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64").replace(/=+$/, "") !== value.replace(/=+$/, "")) {
    throw new TypeError("WEBHOOK_ENCRYPTION_KEY must be base64 for exactly 32 random bytes.");
  }
  return key;
}

export function encryptWebhookSecret(secret, encryptionKey, context = "") {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) throw new TypeError("Webhook signing secrets must contain at least 32 bytes.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptWebhookSecret(ciphertext, encryptionKey, context = "") {
  const [version, ivValue, tagValue, dataValue, extra] = String(ciphertext).split(":");
  if (version !== "v1" || !ivValue || !tagValue || dataValue === undefined || extra !== undefined) throw new Error("Invalid encrypted webhook secret format.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey, Buffer.from(ivValue, "base64url"));
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  decipher.setAAD(Buffer.from(context, "utf8"));
  return Buffer.concat([decipher.update(Buffer.from(dataValue, "base64url")), decipher.final()]).toString("utf8");
}

export function signWebhook(secret, timestamp, rawBody) {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex")}`;
}

export function validateWebhookUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError("Webhook URL must be an absolute HTTPS URL."); }
  if (url.protocol !== "https:" || !url.hostname || url.username || url.password || url.hash || (url.port && url.port !== "443") || isIP(url.hostname)) {
    throw new TypeError("Webhook URL must use a public HTTPS hostname on port 443 without credentials or fragment.");
  }
  return url;
}

export function isPublicWebhookAddress(address, family) {
  if (family !== 4 && family !== 6) return false;
  try {
    if (family === 6 && !globalIpv6.check(address, "ipv6")) return false;
    return !blockedIps.check(address, family === 4 ? "ipv4" : "ipv6");
  } catch { return false; }
}

async function resolvePublicTarget(url, lookupImpl) {
  const answers = await lookupImpl(url.hostname, { all: true, verbatim: true });
  if (!Array.isArray(answers) || answers.length === 0 || answers.some(({ address, family }) => !isPublicWebhookAddress(address, family))) {
    throw new Error("Webhook endpoint resolves to a non-public or unsupported network address.");
  }
  return answers[0];
}

export async function validateWebhookDestination(value, lookupImpl = dnsLookup) {
  const url = validateWebhookUrl(value);
  await resolvePublicTarget(url, lookupImpl);
  return url;
}

function requestHttps(url, pinnedAddress, rawBody, headers, requestImpl) {
  return new Promise((resolve, reject) => {
    const request = requestImpl(url, {
      method: "POST",
      agent: false,
      servername: url.hostname,
      timeout: 8000,
      headers: { ...headers, "content-length": String(rawBody.length), connection: "close" },
      lookup(_hostname, _options, callback) { callback(null, pinnedAddress.address, pinnedAddress.family); },
    }, (response) => {
      let received = 0;
      response.on("data", (chunk) => {
        received += chunk.length;
        if (received > 8192) response.destroy(new Error("Webhook response exceeded 8 KiB."));
      });
      response.on("error", reject);
      response.on("end", () => resolve({ statusCode: response.statusCode || 0 }));
      response.resume();
    });
    request.on("timeout", () => request.destroy(new Error("Webhook delivery timed out.")));
    request.on("error", reject);
    request.end(rawBody);
  });
}

/** Sends a single attempt, pinning HTTPS to a public DNS answer and refusing redirects. */
export async function deliverSignedWebhook({ url: urlValue, secret, eventId, eventType, payload, now = Date.now(), lookupImpl = dnsLookup, requestImpl = httpsRequest }) {
  const url = validateWebhookUrl(urlValue);
  const target = await resolvePublicTarget(url, lookupImpl);
  const rawBody = Buffer.from(JSON.stringify(payload), "utf8");
  if (rawBody.length > 32 * 1024) throw new Error("Webhook payload exceeds 32 KiB.");
  const timestamp = String(Math.floor(now / 1000));
  const signature = signWebhook(secret, timestamp, rawBody);
  const response = await requestHttps(url, target, rawBody, {
    "content-type": "application/json",
    "user-agent": "Ajolopeso-Webhooks/1.0",
    "x-ajolopeso-event-id": eventId,
    "x-ajolopeso-event-type": eventType,
    "x-ajolopeso-timestamp": timestamp,
    "x-ajolopeso-signature": signature,
  }, requestImpl);
  return { statusCode: response.statusCode, delivered: response.statusCode >= 200 && response.statusCode < 300 };
}
