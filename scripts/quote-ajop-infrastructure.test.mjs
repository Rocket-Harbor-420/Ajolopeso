import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { quoteInfrastructure } from "./quote-ajop-infrastructure.mjs";

const artifacts = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
const config = {
  operator: "0x1111111111111111111111111111111111111111",
  deployer: "0x2222222222222222222222222222222222222222",
  lpRecipient: "0x3333333333333333333333333333333333333333",
  votingDelayBlocks: "1", votingPeriodBlocks: "10", executionDelayBlocks: "2", quorumBps: "100"
};
const urls = ["https://first.example", "https://second.example"];
function transport(disagree = false) {
  const methods = [];
  const fetchImpl = async (url, init) => {
    const { method } = JSON.parse(init.body);
    methods.push(method);
    const result = {
      eth_chainId: "0x2105", eth_blockNumber: "0x10", eth_getBlockByNumber: { baseFeePerGas: "0x10" },
      eth_maxPriorityFeePerGas: "0x2", eth_estimateGas: "0x10000", eth_getBalance: "0x100000000",
      eth_getTransactionCount: disagree && new URL(url).hostname === "second.example" ? "0x2" : "0x1", eth_call: "0x20"
    }[method];
    assert.notEqual(result, undefined);
    return Response.json({ jsonrpc: "2.0", result });
  };
  return { fetchImpl, methods };
}
test("quotes three sequential unsigned creations and sums integer fee bounds", async () => {
  const { fetchImpl, methods } = transport();
  const quote = await quoteInfrastructure(config, artifacts, urls, fetchImpl);
  assert.deepEqual(quote.creations.map(x => x.name), ["factory", "liquidity", "budget"]);
  assert.equal(new Set(quote.creations.map(x => x.predictedAddress)).size, 3);
  assert.equal(BigInt(quote.infrastructureFeeUpperBoundWei),
    quote.creations.reduce((sum, item) => sum + BigInt(item.maxFeeWei), 0n));
  assert.equal(quote.signed, false);
  assert.equal(quote.broadcast, false);
  assert.equal(quote.authorization, false);
  assert.ok(quote.excluded.includes("factory launch call and its internal deployments"));
  assert.ok(methods.every(method => !/send|sign/i.test(method)));
});
test("rejects nonce disagreement and non-independent origins", async () => {
  await assert.rejects(quoteInfrastructure(config, artifacts, urls, transport(true).fetchImpl), /nonce disagreement/);
  await assert.rejects(quoteInfrastructure(config, artifacts, [urls[0], urls[0]], transport().fetchImpl), /distinct RPC/);
});
