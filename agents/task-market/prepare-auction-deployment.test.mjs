import test from 'node:test';
import assert from 'node:assert/strict';
import { proposedBudget, costCheck } from './prepare-auction-deployment.mjs';

test('budget must be an explicit positive decimal in ETH', () => {
  assert.equal(proposedBudget('0.00002'),20000000000000n);
  for (const value of [undefined,'0','-1','1e-5','0.0000000000000000001',' 1','01']) {
    assert.throws(() => proposedBudget(value));
  }
});

test('fee proposal includes margins and rejects insufficient budget or balance', () => {
  const input = {gasEstimate:100n,maxFeePerGas:2n,l1Fee:10n,operatorFee:5n,budget:300n,balance:300n};
  assert.deepEqual(costCheck(input),{gas:120n,estimatedMaximum:258n});
  assert.throws(() => costCheck({...input,budget:257n}));
  assert.throws(() => costCheck({...input,balance:257n}));
  assert.throws(() => costCheck({...input,l1Fee:null}));
  assert.throws(() => costCheck({...input,maxFeePerGas:0n}));
});
