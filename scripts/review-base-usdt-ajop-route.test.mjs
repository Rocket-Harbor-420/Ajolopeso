import test from "node:test";
import assert from "node:assert/strict";
import { ROUTE, reviewRoute } from "./review-base-usdt-ajop-route.mjs";

const addr = n => "0x" + n.toString(16).padStart(40, "0");
function client(overrides = {}) {
  return { getChainId: async () => overrides.chain ?? 8453,
    getBlock: async () => ({ number: 100n, hash: overrides.hash ?? "0x" + "11".repeat(32) }),
    getCode: async () => "0x6000",
    readContract: async ({ functionName }) => ({ decimals: 6, l1Token: ROUTE.ethereumUsdt,
      factory: addr(1), getPair: addr(2), token0: ROUTE.usdc, token1: ROUTE.usdt,
      getReserves: [314000000n, 315000000n, 1], getAmountsIn: overrides.quote ?? [1006710n, 1000000n],
      ...overrides })[functionName] };
}
test("route review records agreeing finalized observations without approval", async () => {
  const r = await reviewRoute([client(), client()], () => new Date("2026-12-20T00:00:00Z"));
  assert.equal(r.inputForOneUsdc, "1006710");
  assert.equal(r.approvedForLaunch, false);
  assert.equal(r.broadcast, false);
});
test("rejects wrong chain, mismatched observations and unrecognized token origin", async () => {
  await assert.rejects(reviewRoute([client(), client({ chain: 1 })]), /chain/);
  await assert.rejects(reviewRoute([client(), client({ hash: "0x" + "22".repeat(32) })]), /disagree/);
  await assert.rejects(reviewRoute([client(), client({ l1Token: addr(8) })]), /identity/);
  await assert.rejects(reviewRoute([client(), client({ quote: [1n, 2n] })]), /quote/);
});
