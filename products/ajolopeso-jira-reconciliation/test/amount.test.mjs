import test from 'node:test';
import assert from 'node:assert/strict';
import { usdcToAtomic } from '../src/amount.mjs';

test('converts USDC without floating point rounding', () => {
  for (const [value, expected] of [['1', '1000000'], ['12.50', '12500000'],
    ['0.000001', '1'], ['9999999999999999.999999', '9999999999999999999999']]) {
    assert.equal(usdcToAtomic(value), expected);
  }
});

test('rejects invalid, zero and over-precision amounts', () => {
  for (const value of ['', '0', '0.000000', '-1', '1e3', '1,25', '1.0000001', '01', null]) {
    assert.throws(() => usdcToAtomic(value));
  }
});
