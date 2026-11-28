import test from "node:test";
import assert from "node:assert/strict";
import {
  createPaymentIntentTypedData,
  decodePaymentIntentFromTransport,
  encodePaymentIntentForTransport,
} from "./payment-intent.js";

const token = "0x1111111111111111111111111111111111111111";
const payer = "0x2222222222222222222222222222222222222222";
const recipient = "0x3333333333333333333333333333333333333333";
const signature = `0x${"11".repeat(65)}`;
const orderHash = `0x${"44".repeat(32)}`;

function packet(overrides = {}) {
  const typedData = createPaymentIntentTypedData({
    token,
    payer,
    recipient,
    amountAtomic: "1230000000000000000",
    orderNonce: "7",
    expiresAt: "2000000000",
    orderHash,
  });
  return encodePaymentIntentForTransport({ token, typedData: { ...typedData, ...overrides }, signature });
}

test("encodes and decodes an Ajolopeso payment-intent packet as pending", () => {
  const decoded = decodePaymentIntentFromTransport(packet(), { now: 1900000000 });
  assert.equal(decoded.state, "pending");
  assert.equal(decoded.typedData.message.payer, payer);
  assert.equal(decoded.typedData.message.recipient, recipient);
  assert.equal(decoded.typedData.message.amount, "1230000000000000000");
});

test("rejects expired or malformed payment intents before queueing", () => {
  assert.throws(() => decodePaymentIntentFromTransport(packet(), { now: 2000000000 }), /expired/);
  const malformed = packet({ primaryType: "OtherIntent" });
  assert.throws(() => decodePaymentIntentFromTransport(malformed, { now: 1900000000 }), /domain/);
});
