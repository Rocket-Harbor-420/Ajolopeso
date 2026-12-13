import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import {
  decodeWebhookEncryptionKey,
  decryptWebhookSecret,
  deliverSignedWebhook,
  encryptWebhookSecret,
  isPublicWebhookAddress,
  signWebhook,
  validateWebhookDestination,
  validateWebhookUrl,
} from "./webhooks.js";

test("webhook signing secret is encrypted with authenticated encryption", () => {
  const key = decodeWebhookEncryptionKey(Buffer.alloc(32, 7).toString("base64"));
  const secret = "merchant-signing-secret-with-more-than-32-bytes";
  const context = "ajop-webhook:v1:merchant-test:endpoint-test";
  const ciphertext = encryptWebhookSecret(secret, key, context);
  assert.match(ciphertext, /^v1:/);
  assert.equal(decryptWebhookSecret(ciphertext, key, context), secret);
  assert.throws(() => decryptWebhookSecret(ciphertext, key, "ajop-webhook:v1:other-merchant:endpoint-test"));
  const [version, iv, tag, encrypted] = ciphertext.split(":");
  const changedTag = `${tag[0] === "A" ? "B" : "A"}${tag.slice(1)}`;
  assert.throws(() => decryptWebhookSecret(`${version}:${iv}:${changedTag}:${encrypted}`, key, context));
  assert.throws(() => decodeWebhookEncryptionKey("short"), /32 random bytes/);
});

test("webhook URL validation requires HTTPS, public hostname, and port 443", () => {
  assert.equal(validateWebhookUrl("https://hooks.example.com/v1/ajopeso").hostname, "hooks.example.com");
  for (const value of [
    "http://hooks.example.com",
    "https://127.0.0.1/hook",
    "https://user:pass@hooks.example.com/hook",
    "https://hooks.example.com:8443/hook",
    "https://hooks.example.com/hook#secret",
  ]) assert.throws(() => validateWebhookUrl(value));
});

test("webhook destination DNS resolution rejects any private answer", async () => {
  const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
  await validateWebhookDestination("https://hooks.example.com/event", publicLookup);
  await assert.rejects(
    validateWebhookDestination("https://hooks.example.com/event", async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.4", family: 4 },
    ]),
    /non-public/,
  );
  for (const [address, family] of [
    ["127.0.0.1", 4], ["10.2.3.4", 4], ["169.254.1.1", 4],
    ["::1", 6], ["fc00::1", 6], ["fe80::1", 6], ["2001:db8::1", 6], ["64:ff9b::a00:1", 6], ["5f00::1", 6], ["::ffff:127.0.0.1", 6],
  ]) assert.equal(isPublicWebhookAddress(address, family), false, `${address} must be rejected`);
  assert.equal(isPublicWebhookAddress("8.8.8.8", 4), true);
  assert.equal(isPublicWebhookAddress("2606:4700:4700::1111", 6), true);
});

test("webhook delivery pins the validated DNS result and signs the exact request body", async () => {
  const secret = "merchant-signing-secret-with-more-than-32-bytes";
  const captured = {};
  const requestImpl = (_url, options, onResponse) => {
    captured.options = options;
    const request = new EventEmitter();
    request.setTimeout = () => request;
    request.destroy = (error) => request.emit("error", error);
    request.end = (body) => {
      captured.body = body;
      options.lookup("hooks.example.com", {}, (error, address, family) => {
        assert.equal(error, null);
        captured.pinnedAddress = address;
        captured.pinnedFamily = family;
      });
      const response = new EventEmitter();
      response.statusCode = 204;
      response.resume = () => queueMicrotask(() => response.emit("end"));
      queueMicrotask(() => onResponse(response));
    };
    return request;
  };
  const result = await deliverSignedWebhook({
    url: "https://hooks.example.com/event",
    secret,
    eventId: "event-123",
    eventType: "order.confirmed",
    payload: { id: "event-123", type: "order.confirmed" },
    now: 1_700_000_000_000,
    lookupImpl: async () => [{ address: "93.184.216.34", family: 4 }],
    requestImpl,
  });
  assert.equal(result.delivered, true);
  assert.equal(result.statusCode, 204);
  assert.equal(captured.pinnedAddress, "93.184.216.34");
  assert.equal(captured.pinnedFamily, 4);
  assert.equal(captured.options.headers["x-ajolopeso-event-id"], "event-123");
  assert.equal(captured.options.headers["x-ajolopeso-event-type"], "order.confirmed");
  assert.equal(captured.options.headers["x-ajolopeso-timestamp"], "1700000000");
  assert.equal(captured.options.headers["x-ajolopeso-signature"], signWebhook(secret, "1700000000", captured.body));
});
