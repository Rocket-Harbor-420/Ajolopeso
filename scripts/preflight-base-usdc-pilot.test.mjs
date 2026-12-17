import test from "node:test";
import assert from "node:assert/strict";
import { preflightPilot, RECIPIENT } from "./preflight-base-usdc-pilot.mjs";

const payer = "0x1111111111111111111111111111111111111111";
const urls = ["https://one.example", "https://two.example"];
const hash = "0x" + "a".repeat(64);
function mock({ balance = "0x2710", mismatch = false, revert = false } = {}) {
  return async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    let result;
    if (method === "eth_chainId") result = "0x2105";
    if (method === "eth_getBlockByNumber") result = { number: "0x100", hash: mismatch && url === urls[1] ? "0x" + "b".repeat(64) : hash };
    if (method === "eth_getBalance") result = "0x10000000";
    if (method === "eth_call") {
      if (params[0].data.startsWith("0x70a08231")) result = balance;
      else { if (revert) throw Error("reverted"); result = "0x" + "1".padStart(64, "0"); }
    }
    if (method === "eth_estimateGas") result = "0x1000";
    if (method === "eth_gasPrice") result = "0x2";
    assert.notEqual(result, undefined, "only read-only methods are permitted");
    return { ok: true, json: async () => ({ id: 1, result }) };
  };
}
test("preflight rejects invalid or identical payer and duplicate RPC origins", async () => {
  await assert.rejects(preflightPilot(RECIPIENT, urls, mock()));
  await assert.rejects(preflightPilot(payer, [urls[0], urls[0]], mock()));
});
test("preflight distinguishes wallet review from total fee verification", async () => {
  const r = await preflightPilot(payer, urls, mock());
  assert.equal(r.readyForWalletReview, true);
  assert.equal(r.totalFeeVerified, false);
  assert.deepEqual(r.executionFeeWei, ["8192", "8192"]);
});
test("insufficient funds, disagreement and reverted simulation stop review", async () => {
  for (const options of [{ balance: "0x1" }, { mismatch: true }, { revert: true }]) {
    assert.equal((await preflightPilot(payer, urls, mock(options))).readyForWalletReview, false);
  }
});
