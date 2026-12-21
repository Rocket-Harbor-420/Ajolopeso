import test from "node:test";
import assert from "node:assert/strict";
import { runProductionCli } from "./production.mjs";

test("production CLI lists and exports validated filters without exposing credentials", async () => {
  const calls = [], output = [];
  const options = { env: { AJOLPESO_API_ORIGIN: "https://merchant.example", AJOLPESO_MERCHANT_API_KEY: "a".repeat(43) },
    fetchImpl: async url => { calls.push(new URL(url)); return Response.json({ orders: [] }); }, write: v => output.push(v) };
  await runProductionCli(["list", "--payment-state", "in_review", "--limit", "5"], options);
  await runProductionCli(["export", "--payment-state", "refunded"], options);
  assert.equal(calls[0].searchParams.get("paymentState"), "in_review");
  assert.equal(calls[1].pathname, "/v1/merchant/orders/export.json");
  assert.equal(calls[1].searchParams.get("paymentState"), "refunded");
  assert.ok(output.every(v => !v.includes(options.env.AJOLPESO_MERCHANT_API_KEY)));
  await assert.rejects(runProductionCli(["export", "--offset", "2"], options));
  await assert.rejects(runProductionCli(["list", "--payment-state", "unknown"], options));
  await assert.rejects(runProductionCli(["list", "--limit", "1", "--limit", "2"], options));
});
