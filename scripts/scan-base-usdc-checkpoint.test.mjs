import test from "node:test";
import assert from "node:assert/strict";
import { prepareNextScan } from "./scan-base-usdc-checkpoint.mjs";
import { RECIPIENT } from "./scan-base-usdc-incoming.mjs";

const hash = "0x" + "11".repeat(32);
const urls = ["https://first.example", "https://second.example"];
const checkpoint = {
  agreed: true, chainId: 8453, recipient: RECIPIENT,
  token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", toBlock: "16",
  providers: [{ complete: true, anchorHash: hash }, { complete: true, anchorHash: hash }],
};
function transport({ fork = false, finalized = "0x20", maxLogRange = 1000 } = {}) {
  return async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    if (method === "eth_getLogs" &&
        BigInt(params[0].toBlock) - BigInt(params[0].fromBlock) + 1n > BigInt(maxLogRange)) {
      return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000 } });
    }
    const result = method === "eth_chainId" ? "0x2105"
      : method === "eth_getLogs" ? []
        : { number: params[0] === "finalized" ? finalized : params[0],
          hash: fork && url === urls[1] ? "0x" + "22".repeat(32) : hash };
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  };
}

test("resumes only from a confirmed finalized anchor", async () => {
  const next = await prepareNextScan({ checkpoint, urls, fetchImpl: transport() });
  assert.equal(next.fromBlock, "17");
  assert.equal(next.toBlock, "32");
  assert.equal(next.agreed, true);
  await assert.rejects(prepareNextScan({ checkpoint, urls, fetchImpl: transport({ fork: true }) }));
  assert.equal(await prepareNextScan({ checkpoint, urls, fetchImpl: transport({ finalized: "0x10" }) }), null);
});

test("rejects incomplete checkpoints and bounds the next range", async () => {
  await assert.rejects(prepareNextScan({ checkpoint: { ...checkpoint, agreed: false }, urls, fetchImpl: transport() }));
  await assert.rejects(prepareNextScan({ checkpoint, urls: [urls[0], urls[0]], fetchImpl: transport() }));
  const next = await prepareNextScan({ checkpoint, urls, fetchImpl: transport({ finalized: "0xffff" }) });
  assert.equal(next.toBlock, "20016");
  assert.equal(next.agreed, true);
});

test("defaults to public RPC sized windows and validates overrides", async () => {
  const next = await prepareNextScan({ checkpoint, urls, fetchImpl: transport({ finalized: "0x200", maxLogRange: 100 }) });
  assert.equal(next.agreed, true);
  for (const windowSize of [0, -1, 1001, 1.5, NaN]) {
    await assert.rejects(prepareNextScan({ checkpoint, urls, windowSize, fetchImpl: transport() }));
  }
  const oversized = await prepareNextScan({ checkpoint, urls, windowSize: 200, fetchImpl: transport({ finalized: "0x200", maxLogRange: 100 }) });
  assert.equal(oversized.agreed, false);
});
