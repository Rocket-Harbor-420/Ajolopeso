import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { estimateAjopFactory } from "./estimate-ajop-factory-deploy.mjs";

const artifact = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
const operator = "0x1111111111111111111111111111111111111111";
function transport(chain = "0x2105") {
  const methods = [];
  const fetchImpl = async (_url, init) => {
    assert.equal(init.redirect, "error");
    const { method } = JSON.parse(init.body);
    methods.push(method);
    const result = {
      eth_chainId: chain, eth_blockNumber: "0x10", eth_getBlockByNumber: { baseFeePerGas: "0x10" },
      eth_maxPriorityFeePerGas: "0x2", eth_estimateGas: "0x10000", eth_getBalance: "0x100000000",
      eth_getTransactionCount: "0x1", eth_call: "0x20",
    }[method];
    assert.notEqual(result, undefined);
    return Response.json({ jsonrpc: "2.0", result });
  };
  return { fetchImpl, methods };
}

test("quotes a factory deployment using read-only RPC methods", async () => {
  const { fetchImpl, methods } = transport();
  const quote = await estimateAjopFactory({ artifact, operator, deployer: operator,
    rpcUrl: "https://rpc.example/private-key", fetchImpl, now: () => 1000 });
  assert.equal(quote.chainId, 8453);
  assert.equal(quote.estimatedGas, "65536");
  assert.equal(quote.signed, false);
  assert.equal(quote.broadcast, false);
  assert.equal(quote.fundingShortfallWei, "0");
  assert.equal(JSON.stringify(quote).includes("private-key"), false);
  assert.ok(methods.every((method) => !method.includes("send") && !method.includes("sign")));
});

test("rejects a different chain or insecure endpoint", async () => {
  await assert.rejects(estimateAjopFactory({ artifact, operator, deployer: operator,
    rpcUrl: "https://rpc.example", ...transport("0x1") }), /Base Mainnet/);
  await assert.rejects(estimateAjopFactory({ artifact, operator, deployer: operator,
    rpcUrl: "http://rpc.example" }), /HTTPS/);
});
