import test from "node:test";
import assert from "node:assert/strict";
import { comparePilotPayers } from "./compare-base-pilot-payers.mjs";
import { RECIPIENT } from "./preflight-base-usdc-pilot.mjs";

const one = "0x" + "1".repeat(40), two = "0x" + "2".repeat(40);
test("rejects invalid, duplicate and recipient addresses before any RPC", async () => {
  let calls = 0;
  for (const list of [[], [RECIPIENT], [one, one], ["0x" + "0".repeat(40)], ["bad"]]) {
    await assert.rejects(comparePilotPayers(list, [], async () => { calls++; }));
  }
  assert.equal(calls, 0);
});
test("separates an insufficient payer from a ready payer without sending", async () => {
  const report = await comparePilotPayers([one, two], [], async payer => ({
    agreement: true, usdcAtomic: payer === one ? "0" : "10000", ethWei: "100000",
    simulations: [payer === two, payer === two], finalizedBlock: "123", readyForWalletReview: payer === two
  }));
  assert.deepEqual(report.results[0].reasons, ["insufficient_usdc", "simulation_failed"]);
  assert.equal(report.results[1].status, "ready_for_wallet_review");
  assert.equal(report.signed, false);
  assert.equal(report.broadcast, false);
});
test("one unavailable provider does not hide other payer results", async () => {
  const report = await comparePilotPayers([one, two], [], async payer => {
    if (payer === one) throw Error("private provider detail");
    return { agreement: false, usdcAtomic: "0", ethWei: "0", simulations: [false, false],
      finalizedBlock: "123", readyForWalletReview: false };
  });
  assert.equal(report.results[0].status, "unverified");
  assert.deepEqual(report.results[0].reasons, ["preflight_unavailable"]);
  assert.equal(report.results[1].status, "not_ready");
});