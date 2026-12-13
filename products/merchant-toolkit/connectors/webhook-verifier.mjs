import { createHmac, timingSafeEqual } from "node:crypto";

const EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const TX_HASH = /^0x[0-9a-f]{64}$/i;
const SIGNATURE = /^sha256=([0-9a-f]{64})$/i;
const MAX_BODY_BYTES = 32 * 1024;

function header(headers, name) {
  if (typeof headers?.get === "function") return headers.get(name);
  const key = Object.keys(headers || {}).find((candidate) => candidate.toLowerCase() === name);
  const value = key ? headers[key] : null;
  return Array.isArray(value) ? value[0] : value;
}

/** Verify the signed raw request body before parsing or acting on a webhook. */
export function verifyAjolopesoWebhook({ headers, rawBody, secret, now = Date.now(), toleranceSeconds = 300 }) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw new TypeError("Webhook signing secret must contain at least 32 bytes.");
  }
  if (!Number.isSafeInteger(toleranceSeconds) || toleranceSeconds < 1 || toleranceSeconds > 3600) {
    throw new TypeError("toleranceSeconds must be between 1 and 3600.");
  }
  const body = Buffer.isBuffer(rawBody) ? rawBody : rawBody instanceof Uint8Array ? Buffer.from(rawBody) : null;
  if (!body || body.length === 0 || body.length > MAX_BODY_BYTES) throw new Error("Invalid webhook body size or type.");

  const timestamp = header(headers, "x-ajolopeso-timestamp");
  const eventId = header(headers, "x-ajolopeso-event-id");
  const eventType = header(headers, "x-ajolopeso-event-type");
  const suppliedSignature = header(headers, "x-ajolopeso-signature");
  if (typeof timestamp !== "string" || !/^\d{10}$/.test(timestamp)) throw new Error("Invalid webhook timestamp.");
  const timestampSeconds = Number(timestamp);
  if (Math.abs(Math.floor(now / 1000) - timestampSeconds) > toleranceSeconds) throw new Error("Webhook timestamp is outside the allowed window.");

  const signatureMatch = typeof suppliedSignature === "string" && SIGNATURE.exec(suppliedSignature);
  if (!signatureMatch) throw new Error("Invalid webhook signature format.");
  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest();
  const supplied = Buffer.from(signatureMatch[1], "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new Error("Webhook signature verification failed.");

  let event;
  try { event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); }
  catch { throw new Error("Invalid webhook JSON body."); }
  if (!event || typeof event !== "object" || Array.isArray(event)
    || event.id !== eventId || event.type !== eventType || event.type !== "order.confirmed"
    || !EVENT_ID.test(String(event.id || "")) || typeof event.createdAt !== "string" || !Number.isFinite(Date.parse(event.createdAt))) {
    throw new Error("Webhook event identity or type is invalid.");
  }
  const data = event.data;
  if (!data || data.status !== "confirmed" || !EVENT_ID.test(String(data.orderId || ""))
    || !Number.isSafeInteger(data.chainId) || data.chainId <= 0
    || !ADDRESS.test(String(data.tokenAddress || "")) || !ADDRESS.test(String(data.recipient || ""))
    || typeof data.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(data.amountAtomic)
    || !TX_HASH.test(String(data.transactionHash || ""))
    || typeof data.confirmedBlock !== "string" || !/^(0|[1-9][0-9]*)$/.test(data.confirmedBlock)) {
    throw new Error("Confirmed order webhook payload is invalid.");
  }
  return event;
}
