import test from 'node:test';
import assert from 'node:assert/strict';
import { checkService, serviceOrigin } from './monitor-production.mjs';

const healthy = () => ({ ok: true, databaseHealthy: true, paymentControlHealthy: true,
  paymentMode: 'production', productionPaymentsEnabled: true, paymentsPaused: true,
  networks: [{ chainId: 8453, environment: 'production', rpcEndpointsConfigured: 2,
    rpcEndpointsHealthy: 2, productionTokenContractsVerified: true, productionFinalitySupported: true }] });

function fixture(ready = healthy(), status = 200) {
  return async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (url.includes('/pay/')) {
      assert.equal(options.credentials, 'omit');
      return new Response('<div id="payment-state"></div><button id="refresh-status"></button>' +
        '<a id="refund-explorer"></a><button id="pay"></button><button id="verify"></button>',
      { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (url.endsWith('/openapi.json')) {
      return new Response(JSON.stringify({ openapi: '3.1.0', paths: {
        '/v1/public/orders/{orderId}': { get: { security: [{ CustomerBearer: [] }] } },
      } }), { status: 200 });
    }
    if (url.includes('/v1/')) {
      assert.equal(options.credentials, 'omit');
      return new Response(null, { status: 401 });
    }
    return new Response(JSON.stringify(url.endsWith('/healthz') ? { ok: true } : ready),
      { status: url.endsWith('/healthz') ? 200 : status });
  };
}

test('origins exclude credentials, paths, queries, and unencrypted remote hosts', () => {
  for (const value of ['https://user:pass@example.com', 'https://example.com/key', 'https://example.com/?key=x',
    'http://example.com', 'https://example.com/#x']) assert.throws(() => serviceOrigin(value));
  assert.throws(() => serviceOrigin('http://localhost:8787'));
  assert.equal(serviceOrigin('http://localhost:8787', true), 'http://localhost:8787');
});

test('Sites profile fails when a protected route is accessible or unavailable', async () => {
  const body = { ok: true, service: 'ajolopeso-merchant-api', paymentMode: 'production',
    chainId: 8453, token: 'USDC', databaseHealthy: true, paymentControlHealthy: true,
    orderSchemaReady: true, pilotSchemaReady: true, recipientProofSchemaReady: true,
    secretsConfigured: true, backupStorageConfigured: true, confirmationPolicyConfigured: true,
    paymentsPaused: true, paymentIntakeOpen: false, rpcChecks: 2, rpcEndpointsHealthy: 2,
    rpcDiagnostics: [{ healthy: true, failures: {} }, { healthy: true, failures: {} }] };
  for (const status of [200, 403, null]) {
    const baseFetch = fixture(body);
    const result = await checkService({ origin: 'https://example.com', profile: 'sites',
      fetchImpl: async (url, options) => {
        if (url.endsWith('/v1/operations/backups')) {
          if (status === null) throw new Error('private failure');
          return new Response('private body', { status });
        }
        return baseFetch(url, options);
      } });
    assert.equal(result.ok, false);
    assert.equal(result.checks.protectedRoutesRequireAuth, false);
    assert.equal(JSON.stringify(result).includes('private'), false);
  }
});

test('requires the expected production state and healthy production networks', async () => {
  const run = (body, options = {}) => checkService({ origin: 'https://example.com', fetchImpl: fixture(body), ...options });
  assert.equal((await run(healthy())).ok, true);
  assert.equal((await run(healthy(), { expectActive: true })).ok, false);
  const active = healthy(); active.paymentsPaused = false;
  assert.equal((await run(active, { expectActive: true })).ok, true);
  for (const change of [b => b.databaseHealthy = false, b => b.paymentControlHealthy = false,
    b => b.networks = [], b => b.networks[0].environment = 'testnet',
    b => b.networks[0].rpcEndpointsHealthy = 1, b => b.networks[0].productionFinalitySupported = false,
    b => b.networks[0].productionTokenContractsVerified = false]) {
    const body = healthy(); change(body); assert.equal((await run(body)).ok, false);
  }
});

test('HTTP and transport errors fail closed without exposing provider errors', async () => {
  const unavailable = await checkService({ origin: 'https://example.com', fetchImpl: fixture(healthy(), 503) });
  assert.equal(unavailable.ok, false);
  const failed = await checkService({ origin: 'https://example.com', fetchImpl: async () => { throw new Error('secret'); } });
  assert.equal(failed.ok, false);
  assert.equal(JSON.stringify(failed).includes('secret'), false);
});

test('Sites profile verifies the published schema and rejects incomplete controls', async () => {
  const sites = () => ({ ok: true, service: 'ajolopeso-merchant-api', paymentMode: 'production',
    chainId: 8453, token: 'USDC', databaseHealthy: true, paymentControlHealthy: true,
    orderSchemaReady: true, pilotSchemaReady: true, recipientProofSchemaReady: true,
    secretsConfigured: true, backupStorageConfigured: true,
    confirmationPolicyConfigured: true, paymentsPaused: true, paymentIntakeOpen: false,
    rpcChecks: 2, rpcEndpointsHealthy: 2, rpcDiagnostics: [{ healthy: true, failures: {} }, { healthy: true, failures: {} }] });
  const run = (body, options = {}) => checkService({ origin: 'https://example.com', profile: 'sites', fetchImpl: fixture(body), ...options });
  assert.equal((await run(sites())).ok, true);
  assert.equal((await run(sites(), { profile: 'node' })).ok, false);
  for (const change of [b => b.chainId = 1, b => b.token = 'OTHER', b => b.rpcChecks = 1,
    b => b.rpcDiagnostics[1].healthy = false, b => b.rpcDiagnostics[0].failures = { finality: 'failed' },
    b => b.backupStorageConfigured = false, b => b.orderSchemaReady = false,
    b => b.pilotSchemaReady = false, b => b.recipientProofSchemaReady = false,
    b => b.confirmationPolicyConfigured = false, b => b.paymentIntakeOpen = true]) {
    const body = sites(); change(body); assert.equal((await run(body)).ok, false);
  }
  const active = sites(); active.paymentsPaused = false; active.paymentIntakeOpen = true;
  assert.equal((await run(active, { expectActive: true })).ok, true);
  await assert.rejects(run(sites(), { profile: 'unknown' }));
});

test('503 readiness diagnostics remain useful and redact untrusted messages', async () => {
  const body = { ok: false, rpcDiagnostics: [
    { healthy: false, failures: { chain: 'http_429', provider: 'secret URL or token' } },
    { healthy: true, failures: {} }
  ] };
  const result = await checkService({ origin: 'https://example.com', profile: 'sites',
    fetchImpl: fixture(body, 503) });
  assert.equal(result.ok, false);
  assert.equal(result.http.ready, 503);
  assert.deepEqual(result.rpcFailures, [['http_429'], []]);
  assert.equal(JSON.stringify(result).includes('secret URL'), false);
});

test('Sites profile detects missing checkout controls and public order contract', async () => {
  const body = { ok: true, service: 'ajolopeso-merchant-api', paymentMode: 'production',
    chainId: 8453, token: 'USDC', databaseHealthy: true, paymentControlHealthy: true,
    orderSchemaReady: true, pilotSchemaReady: true, recipientProofSchemaReady: true,
    secretsConfigured: true, backupStorageConfigured: true, confirmationPolicyConfigured: true,
    paymentsPaused: true, paymentIntakeOpen: false, rpcChecks: 2, rpcEndpointsHealthy: 2,
    rpcDiagnostics: [{ healthy: true, failures: {} }, { healthy: true, failures: {} }] };
  for (const [route, check] of [['/pay/', 'checkoutShell'], ['/openapi.json', 'publicOrderContract']]) {
    const baseFetch = fixture(body);
    const result = await checkService({ origin: 'https://example.com', profile: 'sites',
      fetchImpl: async (url, options) => url.includes(route)
        ? new Response('{}', { status: 200, headers: { 'content-type': 'text/html' } })
        : baseFetch(url, options) });
    assert.equal(result.ok, false);
    assert.equal(result.checks[check], false);
  }
});

test('distinguishes edge challenges from service health failures without exposing bodies', async () => {
  const report = await checkService({ origin: 'https://example.com', profile: 'sites',
    fetchImpl: async () => new Response('private challenge page', {
      status: 403, headers: { 'cf-mitigated': 'challenge', 'content-type': 'text/html' }
    }) });
  assert.equal(report.ok, false);
  assert.deepEqual(report.access, { live: 'edge_challenge', ready: 'edge_challenge' });
  assert.equal(report.http.ready, 403);
  assert.equal(JSON.stringify(report).includes('private challenge'), false);
});

test('distinguishes access denial and transport errors', async () => {
  const denied = await checkService({ origin: 'https://example.com',
    fetchImpl: async () => new Response('', { status: 403 }) });
  assert.equal(denied.access.ready, 'access_denied');
  const offline = await checkService({ origin: 'https://example.com',
    fetchImpl: async () => { throw Error('private'); } });
  assert.equal(offline.access.ready, 'transport_error');
});
