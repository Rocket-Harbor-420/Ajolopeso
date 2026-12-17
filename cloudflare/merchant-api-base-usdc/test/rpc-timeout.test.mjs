import assert from "node:assert/strict";
import test from "node:test";
import { verifyAjopBaseUsdcPayment } from "../src/lib/merchant-verifier.js";

test("production verification bounds each RPC request and redacts provider errors", async () => {
  let calls = 0;
  await assert.rejects(verifyAjopBaseUsdcPayment({
    rpcUrl: ["https://one.example/private", "https://two.example/private"],
    orderId: "order",
    transactionHash: "0x" + "11".repeat(32),
    loadOrder: async () => ({
      id: "order", status: "pending", chainId: 8453,
      tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      recipient: "0x" + "22".repeat(20), amountAtomic: "10000",
    }),
    claimTxHash: async () => false,
    fetchImpl: async (_url, options) => {
      calls++;
      assert.ok(options.signal instanceof AbortSignal);
      throw new Error("sensitive provider detail");
    },
  }), error => /RPC request failed/.test(error.message) && !/sensitive|private/.test(error.message));
  assert.equal(calls, 2);
});
