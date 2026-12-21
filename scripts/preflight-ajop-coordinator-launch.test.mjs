import test from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, parseAbi, keccak256 } from "viem";
import { preflightCoordinatorLaunch } from "./preflight-ajop-coordinator-launch.mjs";

const coordinator = "0x1111111111111111111111111111111111111111";
const operator = "0x2222222222222222222222222222222222222222";
const child = "0x3333333333333333333333333333333333333333";
const zero = "0x0000000000000000000000000000000000000000";
const config = { operatorRecipient: operator, teamBeneficiary: operator, lpRecipient: child,
  saleOwner: operator, votingSeconds: 604800, executionDelaySeconds: 172800, quorumBps: 100 };
const evidence = { chainId: 8453, coordinator, tokenDeployer: child, runtimeHashes: [keccak256("0x1234"), keccak256("0x5678")] };
const abi = parseAbi(["function operator() view returns (address)", "function token() view returns (address)",
  "function sale() view returns (address)"]);
const word = value => "0x" + value.slice(2).padStart(64, "0");

function transport({ badChain = false, badCode = false, pending = "0x1" } = {}) {
  const methods = [];
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    const { method, params, id } = request;
    methods.push(method);
    let result;
    if (method === "eth_chainId") result = badChain ? "0x1" : "0x2105";
    else if (method === "eth_getBlockByNumber") result = { number: "0x10", hash: "0x" + "ab".repeat(32), baseFeePerGas: "0x10" };
    else if (method === "eth_getCode") result = badCode ? "0x00" : params[0] === coordinator ? "0x1234" : "0x5678";
    else if (method === "eth_getBalance") result = "0xffffffffffffffff";
    else if (method === "eth_getTransactionCount") result = params[1] === "pending" ? pending : "0x1";
    else if (method === "eth_estimateGas") result = "0x500000";
    else if (method === "eth_gasPrice") result = "0x12";
    else if (method === "eth_call") {
      const data = params[0].data;
      if (params[0].to !== coordinator) result = word("0x1");
      else if (data === encodeFunctionData({ abi, functionName: "operator" })) result = word(operator);
      else if ([encodeFunctionData({ abi, functionName: "token" }), encodeFunctionData({ abi, functionName: "sale" })].includes(data)) result = word(zero);
      else result = "0x";
    } else throw Error("Unexpected method");
    return { ok: true, json: async () => ({ jsonrpc: "2.0", id, result }) };
  };
  return { fetchImpl, methods };
}
const args = { coordinator, operator, config, evidence, urls: ["https://one.example", "https://two.example"] };
test("prepares an unsigned transaction after matching read-only checks", async () => {
  const t = transport();
  const result = await preflightCoordinatorLaunch({ ...args, fetchImpl: t.fetchImpl, now: () => 1000 });
  assert.equal(result.signed, false);
  assert.equal(result.broadcast, false);
  assert.equal(result.unsignedTransaction.to, coordinator);
  assert.equal(result.fundingShortfallWei, "0");
  assert.ok(t.methods.every(method => !/send|sign/i.test(method)));
});
test("rejects wrong chain, runtime and pending nonce", async () => {
  for (const options of [{ badChain: true }, { badCode: true }, { pending: "0x2" }]) {
    await assert.rejects(preflightCoordinatorLaunch({ ...args, fetchImpl: transport(options).fetchImpl }));
  }
});
