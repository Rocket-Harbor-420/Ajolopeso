import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateFixedStablecoin } from './estimate-ajop-fixed-stablecoin.mjs';

const input = { supply: '42000000000000', tokensPerStable: '100', operatorBps: '500', propertyValueUsd: '210000' };

test('current illustrative distribution and nominal sale economics', () => {
  const x = estimateFixedStablecoin({ ...input, payment: '1.25' });
  assert.equal(x.operatorTokens, '2100000000000');
  assert.equal(x.saleInventory, '39900000000000');
  assert.equal(x.hypotheticalFdvUsd, '420000000000.000000000000');
  assert.equal(x.maximumGrossStable, '399000000000.000000');
  assert.equal(x.purchasedTokens, '125.000000');
  assert.equal(x.priceIfPropertyValueWereUsedAsFdvUsd, '0.000000005000000000');
  assert.equal(x.withinInventory, true);
});

test('checks inventory and fractional stablecoin amounts without floating point', () => {
  const small = { supply: '100', tokensPerStable: '10', operatorBps: '500' };
  assert.equal(estimateFixedStablecoin({ ...small, payment: '9.5' }).withinInventory, true);
  assert.equal(estimateFixedStablecoin({ ...small, payment: '9.500001' }).withinInventory, false);
  assert.equal(estimateFixedStablecoin({ ...small, payment: '0.000001' }).purchasedTokens, '0.000010');
});

test('rejects invalid inputs and fractional operator allocations', () => {
  for (const change of [{ supply: '0' }, { tokensPerStable: '0' }, { operatorBps: '10001' },
    { supply: '1' }, { payment: '-1' }, { payment: '1.1234567' }, { propertyValueUsd: 'NaN' }]) {
    assert.throws(() => estimateFixedStablecoin({ ...input, ...change }));
  }
});
