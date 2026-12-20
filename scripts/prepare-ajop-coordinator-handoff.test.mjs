import test from "node:test";
import assert from "node:assert/strict";
import { getContractAddress } from "viem";
import { prepareCoordinatorHandoff } from "./prepare-ajop-coordinator-handoff.mjs";

const operator = "0x1111111111111111111111111111111111111111";
const artifact = { compiler: "test", contracts: { coordinator: {
  abi: [{ type: "constructor", inputs: [{ name: "operator_", type: "address" }], stateMutability: "nonpayable" }],
  evm: { bytecode: { object: "6000" } }
} } };
const urls = ["https://one.example", "https://two.example"];
function mock(disagree = false) {
  const methods = [];
  const fetchImpl = async (url, init) => {
    const { method } = JSON.parse(init.body);
    methods.push(method);
    const result = {
      eth_chainId: "0x2105", eth_blockNumber: "0x10", eth_getBlockByNumber: { baseFeePerGas: "0x10" },
      eth_maxPriorityFeePerGas: "0x2", eth_estimateGas: "0x10000", eth_getBalance: "0x100000000",
      eth_getTransactionCount: disagree && String(url).includes("two.example") ? "0x2" : "0x1", eth_call: "0x20"
    }[method];
    assert.notEqual(result, undefined);
    return Response.json({ jsonrpc: "2.0", result });
  };
  return { fetchImpl, methods };
}
test("handoff is unsigned and uses read-only RPC", async () => {
  const { fetchImpl, methods } = mock();
  const result = await prepareCoordinatorHandoff({ artifact, operator, deployer: operator, urls, fetchImpl, now: () => 1000 });
  assert.equal(result.predictedAddress, getContractAddress({ from: operator, nonce: 1n }));
  assert.equal(result.transaction.chainId, "0x2105");
  assert.equal(result.transaction.value, "0x0");
  assert.equal(result.signed, false);
  assert.equal(result.broadcast, false);
  assert.ok(methods.every(method => !/send|sign/i.test(method)));
});
test("handoff rejects disagreement and repeated providers", async () => {
  await assert.rejects(prepareCoordinatorHandoff({ artifact, operator, deployer: operator, urls, ...mock(true) }), /nonce disagreement/);
  await assert.rejects(prepareCoordinatorHandoff({ artifact, operator, deployer: operator, urls: [urls[0], urls[0]], ...mock() }), /distinct/);
});
