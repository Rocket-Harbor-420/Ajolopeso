import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteCctpUsdcFees } from './cctp-fee-quote.js';

const response = rows => ({ ok: true, json: async () => rows });
const request = { source: 'base', destination: 'arc', amountUsdc: '10.000001' };
test('reads Circle fees and rounds protocol costs up to USDC subunits', async () => {
  const result = await quoteCctpUsdcFees({ ...request, fetchImpl: async (url, options) => {
    assert.equal(url, 'https://iris-api.circle.com/v2/burn/USDC/fees/6/26');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    return response([{ finalityThreshold: 1000, minimumFee: 0.325 }, { finalityThreshold: 2000, minimumFee: 0 }]);
  } });
  assert.equal(result.amountAtomic, '10000001');
  assert.deepEqual(result.quotes.map(q => q.estimatedFeeAtomic), ['326', '0']);
  assert.equal(result.transactionCreated, false);
  assert.equal(result.credited, false);
});
test('rejects malformed routes, amounts, responses and transport failures', async () => {
  for (const change of [{ source: 'unknown' }, { destination: 'base' }, { environment: 'other' },
    { amountUsdc: '0' }, { amountUsdc: '-1' }, { amountUsdc: '0.0000001' }, { amountUsdc: '1e4' }]) {
    await assert.rejects(quoteCctpUsdcFees({ ...request, ...change, fetchImpl: () => { throw Error('unexpected call'); } }), /cctp_invalid/);
  }
  for (const rows of [[], [{ finalityThreshold: 1000, minimumFee: -1 }],
    [{ finalityThreshold: 1000, minimumFee: 1 }, { finalityThreshold: 1000, minimumFee: 2 }],
    [{ finalityThreshold: 999, minimumFee: 0 }], [{ finalityThreshold: 2000, minimumFee: '0' }]]) {
    await assert.rejects(quoteCctpUsdcFees({ ...request, fetchImpl: async () => response(rows) }), /cctp_invalid_quote/);
  }
  await assert.rejects(quoteCctpUsdcFees({ ...request, fetchImpl: async () => { throw Error('private details'); } }), /cctp_quote_unavailable/);
});
test('keeps sandbox and mainnet endpoints separate', async () => {
  await quoteCctpUsdcFees({ ...request, environment: 'testnet', fetchImpl: async url => {
    assert.equal(url, 'https://iris-api-sandbox.circle.com/v2/burn/USDC/fees/6/26');
    return response([{ finalityThreshold: 2000, minimumFee: 0 }]);
  } });
});
