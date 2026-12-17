import test from "node:test";
import assert from "node:assert/strict";
import { checkMerchantCandidate } from "./monitor-merchant-candidate.mjs";

function ready() {
  return {
    ok: true, paymentMode: "production", chainId: 8453, token: "USDC",
    databaseHealthy: true, orderSchemaReady: true, pilotSchemaReady: true,
    paymentControlHealthy: true, secretsConfigured: true, backupStorageConfigured: true,
    confirmationPolicyConfigured: true, paymentsPaused: true, paymentIntakeOpen: false,
    rpcChecks: 2, rpcEndpointsHealthy: 2,
    rpcDiagnostics: [{ healthy: true, failures: {} }, { healthy: true, failures: {} }],
  };
}
function fixture(body, status = 200) {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push(url);
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    const live = url.endsWith("/healthz");
    return new Response(JSON.stringify(live ? { ok: true } : body), { status: live ? 200 : status });
  };
  return { requests, fetchImpl };
}
test("paused candidate passes with one readiness read and no retries", async () => {
  const f = fixture(ready());
  const result = await checkMerchantCandidate({ origin: "https://example.com", fetchImpl: f.fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(f.requests.filter(u => u.endsWith("/readyz")).length, 1);
});
test("degraded RPC fails even if the response claims readiness", async () => {
  const b = ready();
  b.rpcEndpointsHealthy = 1;
  b.rpcDiagnostics[1] = { healthy: false, failures: { chain: "http_429" } };
  const result = await checkMerchantCandidate({ origin: "https://example.com", fetchImpl: fixture(b, 503).fetchImpl });
  assert.equal(result.ok, false);
  assert.equal(result.checks.rpc, false);
  assert.equal(result.rpc.rateLimited, 1);
  assert.equal((await checkMerchantCandidate({ origin: "https://example.com", fetchImpl: fixture(b).fetchImpl })).ok, false);
});
test("unexpected intake, wrong chain, missing controls and transport failures fail closed", async () => {
  for (const mutate of [
    b => b.paymentIntakeOpen = true, b => b.paymentsPaused = false,
    b => b.chainId = 42161, b => b.backupStorageConfigured = false,
    b => delete b.rpcDiagnostics,
  ]) {
    const b = ready(); mutate(b);
    assert.equal((await checkMerchantCandidate({ origin: "https://example.com", fetchImpl: fixture(b).fetchImpl })).ok, false);
  }
  const result = await checkMerchantCandidate({ origin: "https://example.com", fetchImpl: async () => { throw Error("private"); } });
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(result).includes("private"), false);
});
test("active mode requires explicit matching intake state", async () => {
  const b = ready(); b.paymentsPaused = false; b.paymentIntakeOpen = true;
  const opts = { origin: "https://example.com", fetchImpl: fixture(b).fetchImpl };
  assert.equal((await checkMerchantCandidate(opts)).ok, false);
  assert.equal((await checkMerchantCandidate({ ...opts, expectActive: true })).ok, true);
});
