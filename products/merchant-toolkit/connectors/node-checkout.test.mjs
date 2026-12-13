import test from "node:test";
import assert from "node:assert/strict";
import { createAjolopesoCheckout } from "./node-checkout.mjs";

const id = "c6e74b6b-2e75-4bd8-8108-52b6ed34949c";
const token = "A".repeat(43);
const apiReply = {
  id, status: "pending", chainId: 8453,
  tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  tokenSymbol: "USDC", tokenDecimals: 6, environment: "production",
  amountAtomic: "2500000", expiresAt: "2026-12-13T12:00:00.000Z", customerToken: token,
};

function args(overrides = {}) {
  return {
    apiOrigin: "https://api.example.test",
    merchantApiKey: "server-side-key-with-sufficient-length-123456",
    checkoutOrigin: "https://pay.example.test",
    amountAtomic: "2500000",
    idempotencyKey: "woocommerce-order-849201",
    ...overrides,
  };
}

test("creates a scoped checkout URL and keeps API key out of the result", async () => {
  let request;
  const result = await createAjolopesoCheckout(args({ fetchImpl: async (url, init) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify(apiReply), { status: 201 });
  } }));
  assert.equal(request.url, "https://api.example.test/v1/merchant/orders");
  assert.equal(request.init.headers.authorization, `Bearer ${args().merchantApiKey}`);
  assert.equal(request.init.headers["idempotency-key"], "woocommerce-order-849201");
  assert.deepEqual(JSON.parse(request.init.body), { amountAtomic: "2500000", expectedPayer: null, ttlSeconds: 900 });
  const url = new URL(result.checkoutUrl);
  const fragment = new URLSearchParams(url.hash.slice(1));
  assert.equal(url.origin, "https://pay.example.test");
  assert.equal(fragment.get("orderId"), id);
  assert.equal(fragment.get("token"), token);
  assert.equal(JSON.stringify(result).includes(args().merchantApiKey), false);
});

test("returns safe API error code without returning credential or response body", async () => {
  await assert.rejects(createAjolopesoCheckout(args({ fetchImpl: async () => new Response(JSON.stringify({ error: "payments_paused" }), { status: 503 }) })), (error) => {
    assert.equal(error.status, 503);
    assert.equal(error.code, "payments_paused");
    assert.equal(error.message.includes(args().merchantApiKey), false);
    return true;
  });
});

test("rejects invalid amounts, idempotency keys, and non-HTTPS remote origins before fetching", async () => {
  let called = false;
  const fetchImpl = async () => { called = true; };
  await assert.rejects(createAjolopesoCheckout(args({ amountAtomic: "0", fetchImpl })), /amountAtomic/);
  await assert.rejects(createAjolopesoCheckout(args({ idempotencyKey: "short", fetchImpl })), /idempotencyKey/);
  await assert.rejects(createAjolopesoCheckout(args({ apiOrigin: "http://api.example.test", fetchImpl })), /HTTPS/);
  assert.equal(called, false);
});

test("rejects an incomplete or amount-mismatched API response", async () => {
  await assert.rejects(createAjolopesoCheckout(args({ fetchImpl: async () => new Response(JSON.stringify({ ...apiReply, amountAtomic: "1" }), { status: 201 }) })), /incomplete or mismatched/);
});

test("rejects a testnet, wrong-token, or non-production API order", async (t) => {
  for (const [label, changes] of [
    ["testnet", { chainId: 421614, environment: "testnet" }],
    ["wrong token", { tokenAddress: "0x0000000000000000000000000000000000000001" }],
    ["missing production marker", { environment: "testnet" }],
  ]) {
    await t.test(label, async () => {
      await assert.rejects(createAjolopesoCheckout(args({ fetchImpl: async () => new Response(JSON.stringify({ ...apiReply, ...changes }), { status: 201 }) })), /supported Base Mainnet native USDC/);
    });
  }
});

test("does not return a buyer payment URL for a replayed non-pending order", async () => {
  const result = await createAjolopesoCheckout(args({ fetchImpl: async () => new Response(JSON.stringify({ ...apiReply, status: "confirmed", replayed: true }), { status: 200 }) }));
  assert.equal(result.status, "confirmed");
  assert.equal(result.checkoutUrl, null);
});
