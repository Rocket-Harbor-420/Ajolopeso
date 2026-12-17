import test from "node:test";
import assert from "node:assert/strict";
import { compileAjopLaunch } from "./compile-ajop-launch.mjs";
import { expectedFactoryRuntime, reviewAjopFactory } from "./review-ajop-factory-deployment.mjs";

const operator = "0x1111111111111111111111111111111111111111";
const urls = ["https://a.example", "https://b.example"];

test("checks exact immutable runtime on both RPCs and refuses inconsistent results", async () => {
  const artifact = compileAjopLaunch();
  const runtime = expectedFactoryRuntime(artifact, operator);
  const methods = [];
  const transport = (bad = false) => async (url, options) => {
    assert.equal(options.redirect, "error");
    const { method, params } = JSON.parse(options.body);
    methods.push(method);
    const values = { eth_chainId: "0x2105", eth_blockNumber: "0x10", eth_maxPriorityFeePerGas: "0x2",
      eth_getBlockByNumber: { hash: "0x" + "22".repeat(32), baseFeePerGas: "0x10" },
      eth_getBalance: "0xde0b6b3a7640000", eth_getTransactionCount: "0x1", eth_getCode: "0x", eth_estimateGas: "0x10000" };
    const result = method === "eth_call" ? (params[0].to ? "0x20" : bad && String(url).includes("b.example") ? "0x6000" : runtime) : values[method];
    assert.notEqual(result, undefined);
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  };
  const args = { artifact, operator, deployer: operator, urls, now: () => 1000 };
  const result = await reviewAjopFactory({ ...args, fetchImpl: transport() });
  assert.equal(result.providers[0].runtimeSha256, result.providers[1].runtimeSha256);
  assert.equal(result.broadcast, false);
  assert.ok(methods.every(method => !/send|sign/i.test(method)));
  await assert.rejects(reviewAjopFactory({ ...args, fetchImpl: transport(true) }), /runtime/);
  const altered = structuredClone(artifact); altered.contract.evm.bytecode.object += "00";
  await assert.rejects(reviewAjopFactory({ ...args, artifact: altered, fetchImpl: transport() }), /differs/);
});
