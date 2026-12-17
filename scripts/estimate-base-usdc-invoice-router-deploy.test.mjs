import assert from "node:assert/strict";
import test from "node:test";
import { toFunctionSelector } from "viem";
import { estimateBaseUsdcRouterDeployment } from "./estimate-base-usdc-invoice-router-deploy.mjs";

const addresses = {
  treasury: "0x1111111111111111111111111111111111111111",
  invoiceManager: "0x2222222222222222222222222222222222222222",
  deployer: "0x3333333333333333333333333333333333333333",
};

function mockedRpc({ chainId = "0x2105" } = {}) {
  const requests = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    let result;
    switch (body.method) {
      case "eth_chainId": result = chainId; break;
      case "eth_blockNumber": result = "0x1234"; break;
      case "eth_getBlockByNumber":
        assert.equal(body.params[0], "0x1234");
        result = { baseFeePerGas: "0x3b9aca00" };
        break;
      case "eth_maxPriorityFeePerGas": result = "0x3b9aca0"; break;
      case "eth_estimateGas":
        assert.equal(body.params[1], "0x1234");
        result = "0x989680";
        break;
      case "eth_getBalance":
        assert.equal(body.params[1], "0x1234");
        result = "0x0";
        break;
      case "eth_getTransactionCount":
        assert.equal(body.params[1], "0x1234");
        result = "0x100";
        break;
      case "eth_call": {
        assert.equal(body.params[1], "0x1234");
        const data = body.params[0].data;
        result = data.startsWith(toFunctionSelector("getL1FeeUpperBound(uint256)"))
          ? `0x${(0x100000n).toString(16).padStart(64, "0")}`
          : `0x${(0x200000n).toString(16).padStart(64, "0")}`;
        break;
      }
      default: throw new Error(`Unexpected RPC method ${body.method}`);
    }
    return Response.json({ jsonrpc: "2.0", id: body.id, result });
  };
  return { fetchImpl, requests };
}

test("estimates Base deploy fee components using constructor data and the official fee oracle", async () => {
  const { fetchImpl, requests } = mockedRpc();
  const estimate = await estimateBaseUsdcRouterDeployment({
    rpcUrl: "https://rpc.example/base",
    ...addresses,
    fetchImpl,
    now: () => Date.parse("2026-12-12T23:50:00.000Z"),
  });

  assert.equal(estimate.chainId, 8453);
  assert.equal(estimate.blockNumber, "4660");
  assert.equal(estimate.estimatedGas, "10000000");
  assert.equal(estimate.gasLimitWithBuffer, "12000000");
  assert.equal(estimate.l2ExecutionFeeEstimateWei, "10625000000000000");
  assert.equal(estimate.l1FeeUpperBoundWei, "1048576");
  assert.equal(estimate.operatorFeeWei, "2097152");
  assert.equal(estimate.maxTotalFeeWei, "29700000003145728");
  assert.equal(estimate.fundingShortfallWei, estimate.maxTotalFeeWei);
  assert.equal(estimate.expiresAt, "2026-12-12T23:55:00.000Z");

  const estimateRequest = requests.find((request) => request.method === "eth_estimateGas");
  assert.equal(estimateRequest.params[0].from, addresses.deployer);
  assert.equal(estimateRequest.params[0].to, undefined, "contract deployment has no destination address");
  assert.ok(estimateRequest.params[0].data.length > 6500, "creation bytecode and constructor arguments are included");
  const oracleCalls = requests.filter((request) => request.method === "eth_call");
  assert.equal(oracleCalls.length, 2);
  assert.ok(oracleCalls.every((request) => request.params[0].to === "0x420000000000000000000000000000000000000f"));
  assert.ok(oracleCalls.every((request) => request.params[0].data.length === 74));
  const size = BigInt("0x" + oracleCalls[0].params[0].data.slice(10));
  assert.ok(size >= BigInt((estimateRequest.params[0].data.length - 2) / 2 + 64),
    "the fee bound includes both full-width signature fields");
});

test("rejects wrong-chain, malformed address, and non-HTTPS RPC configurations", async () => {
  const wrongChain = mockedRpc({ chainId: "0x14a34" });
  await assert.rejects(
    estimateBaseUsdcRouterDeployment({ rpcUrl: "https://rpc.example", ...addresses, fetchImpl: wrongChain.fetchImpl }),
    /Wrong chain/,
  );
  const correctChain = mockedRpc();
  await assert.rejects(
    estimateBaseUsdcRouterDeployment({ rpcUrl: "http://rpc.example", ...addresses, fetchImpl: correctChain.fetchImpl }),
    /HTTPS/,
  );
  await assert.rejects(
    estimateBaseUsdcRouterDeployment({ rpcUrl: "https://rpc.example", ...addresses, treasury: "0x0000000000000000000000000000000000000000", fetchImpl: correctChain.fetchImpl }),
    /non-zero EVM address/,
  );
});

test("accepts ABI uint256 results with leading zero padding and rejects malformed return data", async () => {
  const { fetchImpl } = mockedRpc();
  const estimate = await estimateBaseUsdcRouterDeployment({
    rpcUrl: "https://rpc.example/base",
    ...addresses,
    fetchImpl,
  });
  assert.equal(estimate.l1FeeUpperBoundWei, "1048576");
  assert.equal(estimate.operatorFeeWei, "2097152");

  const malformed = async (_url, init) => {
    const body = JSON.parse(init.body);
    const result = body.method === "eth_call" ? "0x100000" : mockedRpc().fetchImpl;
    if (body.method === "eth_call") return Response.json({ jsonrpc: "2.0", id: body.id, result });
    return mockedRpc().fetchImpl(_url, init);
  };
  await assert.rejects(
    estimateBaseUsdcRouterDeployment({ rpcUrl: "https://rpc.example/base", ...addresses, fetchImpl: malformed }),
    /invalid (L1 fee upper bound|operator fee)/,
  );
});
