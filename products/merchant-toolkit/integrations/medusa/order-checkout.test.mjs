import test from "node:test";
import assert from "node:assert/strict";
import { createMedusaOrderCheckout, medusaOrderIdempotencyKey } from "./order-checkout.mjs";

test("keys are stable per store and order", () => {
  assert.equal(medusaOrderIdempotencyKey("store_a", "order_a"), medusaOrderIdempotencyKey("store_a", "order_a"));
  assert.notEqual(medusaOrderIdempotencyKey("store_a", "order_a"), medusaOrderIdempotencyKey("store_b", "order_a"));
  assert.throws(() => medusaOrderIdempotencyKey("store_a", "../order"));
});

test("passes the approved quote and stable key to the server connector", async () => {
  let request;
  const result = await createMedusaOrderCheckout({
    storeId: "store_a", orderId: "order_a", quote: { approved: true, asset: "USDC", chainId: 8453, amountAtomic: "12500000" },
    apiOrigin: "https://api.example", checkoutOrigin: "https://checkout.example", merchantApiKey: "x".repeat(32),
    fetchImpl: async (url, options) => {
      request = { url, options };
      return Response.json({ id: "123e4567-e89b-42d3-a456-426614174000", customerToken: "a".repeat(32), amountAtomic: "12500000", chainId: 8453, environment: "production", tokenAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", tokenSymbol: "USDC", tokenDecimals: 6, status: "pending" });
    },
  });
  assert.equal(request.options.headers["idempotency-key"], medusaOrderIdempotencyKey("store_a", "order_a"));
  assert.equal(JSON.parse(request.options.body).amountAtomic, "12500000");
  assert.equal(new URL(result.checkoutUrl).origin, "https://checkout.example");
});

test("rejects unapproved or wrong-network quotes before any request", async () => {
  let called = false;
  for (const quote of [{ approved: false, asset: "USDC", chainId: 8453, amountAtomic: "1" }, { approved: true, asset: "USDC", chainId: 1, amountAtomic: "1" }]) {
    await assert.rejects(createMedusaOrderCheckout({ storeId: "store_a", orderId: "order_a", quote, fetchImpl: async () => { called = true; } }));
  }
  assert.equal(called, false);
});
