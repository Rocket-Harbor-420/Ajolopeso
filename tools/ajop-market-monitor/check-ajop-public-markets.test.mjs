import test from 'node:test';
import assert from 'node:assert/strict';
import { checkProbe, probes } from './check-ajop-public-markets.mjs';

const response = (status, body) => async () => ({ status, json: async () => body });
test('a ticker match remains a candidate until identity is verified', async () => {
  const result = await checkProbe(probes[0], response(200, { retCode: 0, result: { list: [{ symbol: 'AJOPUSDT', baseCoin: 'AJOP', status: 'Trading' }] } }));
  assert.equal(result.state, 'candidate_requires_identity_verification');
});
test('known missing pair and an API failure are distinct', async () => {
  assert.equal((await checkProbe(probes[1], response(400, { code: -1121 }))).state, 'no_match_in_queried_route');
  assert.equal((await checkProbe(probes[1], response(451, { msg: 'restricted' }))).state, 'inconclusive');
  assert.equal((await checkProbe(probes[0], async () => { throw new Error('offline'); })).state, 'inconclusive');
});
test('CoinGecko search requires both the name and symbol', async () => {
  const result = await checkProbe(probes[7], response(200, { coins: [{ name: 'Other', symbol: 'AJOP' }] }));
  assert.equal(result.state, 'no_match_in_queried_route');
});
test('Gate invalid AJOP is distinct from an invalid quote currency', async () => {
  assert.equal((await checkProbe(probes[5], response(400, { label: 'INVALID_CURRENCY', message: 'Invalid currency AJOP' }))).state, 'no_match_in_queried_route');
  assert.equal((await checkProbe(probes[5], response(400, { label: 'INVALID_CURRENCY', message: 'Invalid currency USDT' }))).state, 'inconclusive');
});
