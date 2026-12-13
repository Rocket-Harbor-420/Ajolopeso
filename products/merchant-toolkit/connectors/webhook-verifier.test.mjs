import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyAjolopesoWebhook } from "./webhook-verifier.mjs";

const secret = "test-only-webhook-secret-32-bytes-minimum";
const event = {
  id: "c6e74b6b-2e75-4bd8-8108-52b6ed34949c",
  type: "order.confirmed",
  createdAt: "2026-12-12T12:00:00.000Z",
  data: {
    orderId: "3a79db92-7ca1-4b1e-8e0d-ccdd7f46b946",
    status: "confirmed",
    chainId: 8453,
    tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    recipient: "0x556cA364EA9512fca9E501349630EfF15f16B9a9",
    amountAtomic: "2500000",
    transactionHash: `0x${"a".repeat(64)}`,
    confirmedBlock: "12345",
  },
};
const timestamp = "1797076800";

function signedRequest(payload = event, at = timestamp) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  const signature = createHmac("sha256", secret).update(`${at}.`).update(rawBody).digest("hex");
  return {
    rawBody,
    headers: {
      "x-ajolopeso-timestamp": at,
      "x-ajolopeso-event-id": payload.id,
      "x-ajolopeso-event-type": payload.type,
      "x-ajolopeso-signature": `sha256=${signature}`,
    },
  };
}

test("accepts authentic order.confirmed event with bounded age", () => {
  const request = signedRequest();
  assert.deepEqual(verifyAjolopesoWebhook({ ...request, secret, now: 1797076800000 }), event);
});

test("rejects altered body and forged signatures", () => {
  const request = signedRequest();
  const changed = Buffer.from(request.rawBody.toString().replace("2500000", "3500000"));
  assert.throws(() => verifyAjolopesoWebhook({ ...request, rawBody: changed, secret, now: 1797076800000 }), /signature verification failed/);
  assert.throws(() => verifyAjolopesoWebhook({ ...request, headers: { ...request.headers, "x-ajolopeso-signature": `sha256=${"0".repeat(64)}` }, secret, now: 1797076800000 }), /signature verification failed/);
});

test("rejects stale, mismatched, or unsupported events", () => {
  const request = signedRequest();
  assert.throws(() => verifyAjolopesoWebhook({ ...request, secret, now: 1797077200000 }), /outside the allowed window/);
  assert.throws(() => verifyAjolopesoWebhook({ ...request, headers: { ...request.headers, "x-ajolopeso-event-type": "order.pending" }, secret, now: 1797076800000 }), /identity or type/);
  const badPayload = signedRequest({ ...event, data: { ...event.data, amountAtomic: "0" } });
  assert.throws(() => verifyAjolopesoWebhook({ ...badPayload, secret, now: 1797076800000 }), /payload is invalid/);
});

test("requires a raw body and a sufficiently long secret", () => {
  const request = signedRequest();
  assert.throws(() => verifyAjolopesoWebhook({ ...request, rawBody: JSON.parse(request.rawBody), secret, now: 1797076800000 }), /body size or type/);
  assert.throws(() => verifyAjolopesoWebhook({ ...request, secret: "short", now: 1797076800000 }), /at least 32 bytes/);
});
