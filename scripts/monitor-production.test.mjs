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
