import assert from "node:assert/strict";
import test from "node:test";
import { createMerchantCheckoutClient, MerchantCheckoutError } from "./merchant-checkout.js";

const orderId = "c0b4a674-dbc1-4c31-a017-1e68c682e42d";
const customerToken = "x".repeat(43);
const transactionHash = `0x${"a".repeat(64)}`;

test("public checkout client reads order and submits only a validated transaction hash", async () => {
  const calls = [];
  const client = createMerchantCheckoutClient({
    apiBaseUrl: "https://payments.example/",
    orderId,
    customerToken,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return new Response(JSON.stringify(calls.length === 1
        ? { id: orderId, status: "pending", chainId: 84532, amountAtomic: "1000000" }
        : { state: "pending", transactionHash }), { status: calls.length === 1 ? 200 : 202 });
    },
  });

  assert.deepEqual(await client.getOrder(), { id: orderId, status: "pending", chainId: 84532, amountAtomic: "1000000" });
  assert.deepEqual(await client.submitTransaction(transactionHash.toUpperCase().replace("0X", "0x")), { state: "pending", transactionHash });
  assert.equal(calls[0].url, `https://payments.example/v1/public/orders/${orderId}`);
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.headers.authorization, `Bearer ${customerToken}`);
  assert.equal(calls[0].options.credentials, "omit");
  assert.equal(calls[1].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[1].options.body), { transactionHash });
  assert.throws(() => client.submitTransaction("0x1234"), /32-byte EVM/);
  assert.throws(() => client.submitTransaction(transactionHash, "0x1234"), /65-byte/);
  const signature = `0x${"b".repeat(130)}`;
  await client.submitTransaction(transactionHash, signature);
  assert.deepEqual(JSON.parse(calls[2].options.body), { transactionHash, payerAuthorization: signature });
});

test("checkout client rejects unsafe API origins and malformed buyer capabilities", () => {
  assert.throws(() => createMerchantCheckoutClient({ apiBaseUrl: "http://payments.example", orderId, customerToken }), /HTTPS/);
  assert.throws(() => createMerchantCheckoutClient({ apiBaseUrl: "https://user:pass@payments.example", orderId, customerToken }), /credentials/);
  assert.throws(() => createMerchantCheckoutClient({ apiBaseUrl: "https://payments.example", orderId: "bad", customerToken }), /UUID/);
  assert.throws(() => createMerchantCheckoutClient({ apiBaseUrl: "https://payments.example", orderId, customerToken: "bad" }), /malformed/);
});

test("checkout client exposes bounded API errors without returning server response bodies", async () => {
  const client = createMerchantCheckoutClient({
    apiBaseUrl: "https://payments.example",
    orderId,
    customerToken,
    fetchImpl: async () => new Response(JSON.stringify({ error: "order_expired", requestId: "req-123", secret: "must-not-leak" }), { status: 409 }),
  });
  await assert.rejects(client.getOrder(), (error) => {
    assert.ok(error instanceof MerchantCheckoutError);
    assert.equal(error.status, 409);
    assert.equal(error.code, "order_expired");
    assert.equal(error.requestId, "req-123");
    assert.equal(error.message.includes("must-not-leak"), false);
    return true;
  });
});
