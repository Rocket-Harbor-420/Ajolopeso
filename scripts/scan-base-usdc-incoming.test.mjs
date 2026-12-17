import test from "node:test";
import assert from "node:assert/strict";
import { scanIncoming } from "./scan-base-usdc-incoming.mjs";

const urls = ["https://one.example", "https://two.example"];
function mock(mode) {
  return async (url, options) => {
    const { method } = JSON.parse(options.body);
    let result;
    if (method === "eth_chainId") result = "0x2105";
    if (method === "eth_getBlockByNumber") result = { number: "0x200" };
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
});
