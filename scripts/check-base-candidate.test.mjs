import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBaseCandidate } from './check-base-candidate.mjs';

const hash = '0x' + 'ab'.repeat(32);
function fixture({ readyChanges = {}, rpcChain = '0x2105', rpcHash = hash, rpcFailure = false } = {}) {
  const ready = { ok: true, service: 'ajolopeso-merchant-api', paymentMode: 'production', chainId: 8453,
    token: 'USDC', databaseHealthy: true, orderSchemaReady: true, paymentControlHealthy: true,
    secretsConfigured: true, backupStorageConfigured: true, confirmationPolicyConfigured: true,
    rpcChecks: 2, rpcEndpointsHealthy: 2, paymentsPaused: true, paymentIntakeOpen: false, ...readyChanges };
  return async (url, options) => {
    if (url.endsWith('/healthz')) return Response.json({ ok: true, paymentIntakeOpen: ready.paymentIntakeOpen });
    if (url.endsWith('/readyz')) return Response.json(ready);
    assert.equal(options.method, 'POST');
    const { method } = JSON.parse(options.body);
    if (rpcFailure) throw new Error('private provider error');
    const result = { eth_chainId: rpcChain, eth_getBlockByNumber: { number: '0x100', hash: rpcHash },
      eth_getCode: '0x6000', eth_call: '0x' + '6'.padStart(64, '0') }[method];
    assert.ok(result);
    return Response.json({ jsonrpc: '2.0', id: 1, result });
  };
}
const run = (settings, options = {}) => checkBaseCandidate({ origin: 'https://service.example',
  fetchImpl: fixture(settings), ...options });

test('observes paused and active states separately', async () => {
  assert.equal((await run()).ok, true);
  assert.equal((await run({}, { expectActive: true })).ok, false);
  assert.equal((await run({ readyChanges: { paymentsPaused: false, paymentIntakeOpen: true } }, { expectActive: true })).ok, true);
});

test('fails closed on incomplete controls, chain mismatch and RPC failure', async () => {
  for (const settings of [{ readyChanges: { paymentControlHealthy: false } }, { readyChanges: { token: 'other' } },
    { readyChanges: { rpcEndpointsHealthy: 1 } }, { rpcChain: '0x1' }, { rpcFailure: true }]) {
    const result = await run(settings);
    assert.equal(result.ok, false);
    assert.equal(JSON.stringify(result).includes('private provider error'), false);
  }
  await assert.rejects(run({}, { providers: ['https://same.example/a', 'https://same.example/b'] }));
});
