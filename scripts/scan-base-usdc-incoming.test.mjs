import test from "node:test";
import assert from "node:assert/strict";
import { scanIncoming } from "./scan-base-usdc-incoming.mjs";

const urls = ["https://one.example", "https://two.example"];
function mock(mode) {
  return async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    let result;
    if (method === "eth_chainId") result = "0x2105";
    if (method === "eth_getBlockByNumber") result = {
      number: params[0] === "finalized" ? "0x200" : params[0],
      hash: "0x" + (mode === "fork" && url === urls[0] ? "22" : "11").repeat(32),
    };
    if (method === "eth_getLogs") {
      if (mode === "fail" && url === urls[0]) throw Error("limited");
      result = mode === "invalid" && url === urls[0] ? [{ removed: true }] : [];
    }
    return { ok: true, json: async () => ({ id: 1, result }) };
  };
}
test("requires two independent origins", async () => {
  await assert.rejects(scanIncoming({ urls: [urls[0], urls[0]], from: 1n, to: 2n }));
});

test("bounds configurable RPC log windows and covers the inclusive range", async () => {
  await assert.rejects(scanIncoming({ urls, from: 1n, to: 2n, windowSize: 1001, fetchImpl: mock() }));
  const ranges = [];
  const fetchImpl = async (_url, options) => {
    const { method, params } = JSON.parse(options.body);
    let result = method === "eth_chainId" ? "0x2105" : {
      number: params?.[0] === "finalized" ? "0x1000" : params?.[0], hash: "0x" + "11".repeat(32),
    };
    if (method === "eth_getLogs") {
      ranges.push([BigInt(params[0].fromBlock), BigInt(params[0].toBlock)]);
      result = [];
    }
    return { ok: true, json: async () => ({ id: 1, result }) };
  };
  const result = await scanIncoming({ urls, from: 1n, to: 1001n, windowSize: 1000, fetchImpl });
  assert.equal(result.agreed, true);
  assert.deepEqual(ranges.sort((a, b) => Number(a[0] - b[0])), [[1n, 1000n], [1n, 1000n], [1001n, 1001n], [1001n, 1001n]]);
});
test("requires finalized range", async () => {
  await assert.rejects(scanIncoming({ urls, from: 1n, to: 513n, fetchImpl: mock() }));
});
test("reports agreement only for complete scans", async () => {
  const params = { urls, from: 1n, to: 101n };
  assert.equal((await scanIncoming({ ...params, fetchImpl: mock() })).agreed, true);
  for (const mode of ["fail", "invalid"]) {
    const result = await scanIncoming({ ...params, fetchImpl: mock(mode) });
    assert.equal(result.agreed, false);
    assert.equal(result.providers[0].failedRanges.length, 2);
  }
  assert.equal((await scanIncoming({ ...params, fetchImpl: mock("fork") })).agreed, false);
});
