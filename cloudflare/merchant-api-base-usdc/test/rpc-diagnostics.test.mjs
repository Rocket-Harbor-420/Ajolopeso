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
