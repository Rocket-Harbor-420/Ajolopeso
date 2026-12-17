import test from "node:test";
import assert from "node:assert/strict";
import { preflightPilot, RECIPIENT } from "./preflight-base-usdc-pilot.mjs";

const payer = "0x1111111111111111111111111111111111111111";
const urls = ["https://one.example", "https://two.example"];
const hash = "0x" + "a".repeat(64);
function mock({ balance = "0x2710", mismatch = false, revert = false, oracleFailure = false, eth = "0x10000000", nonceMismatch = false } = {}) {
  return async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    let result;
    if (method === "eth_chainId") result = "0x2105";
    if (method === "eth_getBlockByNumber") result = { number: "0x100", baseFeePerGas: "0x1", hash: mismatch && url === urls[1] ? "0x" + "b".repeat(64) : hash };
    if (method === "eth_getBalance") result = eth;
    if (method === "eth_getTransactionCount") result = nonceMismatch && url === urls[1] ? "0x2" : "0x1";
    if (method === "eth_call") {
      if (params[0].to.toLowerCase() === "0x420000000000000000000000000000000000000f") {
        if (oracleFailure) throw Error("oracle unavailable");
        result = "0x" + "a".padStart(64, "0");
      } else if (params[0].data.startsWith("0x70a08231")) result = balance;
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
  assert.equal(r.feeEstimates[0].l1Fee, "10");
  assert.equal(r.feeEstimates[0].operatorFee, "10");
  assert.equal(r.feeEstimates[0].estimatedTotal, "14768");
});
test("insufficient funds, disagreement and reverted simulation stop review", async () => {
  for (const options of [{ balance: "0x1" }, { mismatch: true }, { revert: true },
    { oracleFailure: true }, { eth: "0x3000" }, { nonceMismatch: true }]) {
    assert.equal((await preflightPilot(payer, urls, mock(options))).readyForWalletReview, false);
  }
});

import { decodeFunctionData, parseTransaction } from "viem";
import { BASE_GAS_PRICE_ORACLE, estimateBasePilotFees } from "./base-pilot-fees.mjs";

test("fee oracle receives a type-2 Base transaction and the buffered gas limit", async () => {
  const abi = [
    { type: "function", name: "getL1Fee", inputs: [{ type: "bytes" }], outputs: [{ type: "uint256" }] },
    { type: "function", name: "getOperatorFee", inputs: [{ type: "uint256" }], outputs: [{ type: "uint256" }] },
  ];
  const calls = [];
  const rpc = async (method, params) => {
    if (method === "eth_getTransactionCount") {
      assert.deepEqual(params, [payer, "0x100"]);
      return "0x3";
    }
    assert.equal(method, "eth_call");
    assert.equal(params[0].to, BASE_GAS_PRICE_ORACLE);
    assert.equal(params[1], "0x100");
    calls.push(decodeFunctionData({ abi, data: params[0].data }));
    return "0x" + "1".padStart(64, "0");
  };
  const data = "0xa9059cbb" + "0".repeat(128);
  const result = await estimateBasePilotFees({ rpc, block: "0x100", header: { baseFeePerGas: "0xa" },
    payer, token: RECIPIENT, data, gas: 100n, gasPrice: 12n });
  const tx = parseTransaction(calls[0].args[0]);
  assert.equal(tx.type, "eip1559");
  assert.equal(tx.chainId, 8453);
  assert.equal(tx.nonce, 3);
  assert.equal(tx.gas, 120n);
  assert.equal(tx.data, data);
  assert.equal(calls[1].args[0], 120n);
  assert.equal(result.estimatedTotal, 2642n);
});

test("unusable fee oracle responses fail closed", async () => {
  const rpc = async method => method === "eth_getTransactionCount" ? "0x0" : "0x";
  await assert.rejects(estimateBasePilotFees({ rpc, block: "0x100", header: { baseFeePerGas: "0xa" },
    payer, token: RECIPIENT, data: "0x", gas: 100n, gasPrice: 12n }));
});
