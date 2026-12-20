import assert from "node:assert/strict";
import test from "node:test";
import { handleRequest } from "../src/index.js";

test("readiness reports safe RPC failure categories without leaking URLs or errors", async () => {
  const env = {
    BASE_MAINNET_RPC_URL: "https://first.example/private-key",
    BASE_MAINNET_RPC_FALLBACK_URL: "https://second.example/private-key",
    FETCH: async (url) => {
      if (url.includes("first")) return new Response("private response", { status: 403 });
      throw new Error("secret network detail");
    },
  };
  const response = await handleRequest(new Request("https://example.invalid/readyz"), env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.paymentIntakeOpen, false);
  assert.deepEqual(body.rpcDiagnostics[0].failures, {
    chain: "http_403", code: "http_403", decimals: "http_403", finality: "http_403",
  });
  assert.equal(body.rpcDiagnostics[1].failures.chain, "request_failed");
  assert.doesNotMatch(JSON.stringify(body), /private-key|secret network|private response|example/);
});

test("readiness retries a rate-limited read once and validates both providers", async () => {
  const calls = new Map();
  const env = {
    BASE_MAINNET_RPC_URL: "https://first.example/rpc",
    BASE_MAINNET_RPC_FALLBACK_URL: "https://second.example/rpc",
    FETCH: async (url, request) => {
      const count = (calls.get(url) || 0) + 1;
      calls.set(url, count);
      if (count === 1) return new Response(null, { status: 429, headers: { "retry-after": "0" } });
      const results = JSON.parse(request.body).map(({ id, method }) => ({ id, result:
        method === "eth_chainId" ? "0x2105" : method === "eth_getCode" ? "0x6001" :
          method === "eth_call" ? "0x06" : { number: "0x64", hash: `0x${"11".repeat(32)}`, timestamp: `0x${Math.floor(Date.now()/1000).toString(16)}` } }));
      return Response.json(results);
    },
  };
  const response = await handleRequest(new Request("https://example.invalid/readyz"), env);
  const body = await response.json();
  assert.ok(body.rpcDiagnostics.every(item => item.healthy));
  assert.deepEqual([...calls.values()], [2, 2]);
});

test("readiness does not retry a long rate limit or mark it healthy", async () => {
  let calls = 0;
  const env = {
    BASE_MAINNET_RPC_URL: "https://first.example/rpc",
    BASE_MAINNET_RPC_FALLBACK_URL: "https://second.example/rpc",
    FETCH: async () => { calls++; return new Response(null, { status: 429, headers: { "retry-after": "60", "cf-ray": "private-ray" } }); },
  };
  const response = await handleRequest(new Request("https://example.invalid/readyz"), env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.paymentIntakeOpen, false);
  assert.equal(calls, 2);
  assert.ok(body.rpcDiagnostics.every(item => !item.healthy && item.failures.chain === "http_429"));
  assert.ok(body.rpcDiagnostics.every(item => item.rateLimit.retryAfterSeconds === 60 && item.rateLimit.cloudflareResponse));
  assert.doesNotMatch(JSON.stringify(body), /private-ray/);
});

test("readiness rejects stale, future and missing finalized block timestamps", async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const timestamp of [undefined, "0x" + (now - 1860).toString(16), "0x" + (now + 120).toString(16)]) {
    const env = {
      BASE_MAINNET_RPC_URL: "https://first.example/rpc", BASE_MAINNET_RPC_FALLBACK_URL: "https://second.example/rpc",
      FETCH: async (_url, request) => Response.json(JSON.parse(request.body).map(({ id, method }) => ({ id,
        result: method === "eth_chainId" ? "0x2105" : method === "eth_getCode" ? "0x6001" :
          method === "eth_call" ? "0x06" : { number: "0x64", hash: `0x${"11".repeat(32)}`, timestamp } }))),
    };
    const response = await handleRequest(new Request("https://example.invalid/readyz"), env);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.ok(body.rpcDiagnostics.every(item => !item.healthy && item.failures.finality === "stale_or_invalid_timestamp"));
  }
});
