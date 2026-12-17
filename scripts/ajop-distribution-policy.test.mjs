import test from 'node:test';
import assert from 'node:assert/strict';
import { planDistribution } from './ajop-distribution-policy.mjs';

test('allocates exactly 5% immediately and 95% to purchases', () => {
  const plan = planDistribution('42000000000');
  assert.equal(plan.operatorInitiallyUnlocked, '2100000000');
  assert.equal(plan.purchaseOnlyInventory, '39900000000');
  assert.equal(plan.otherAllocations, '0');
  assert.equal(plan.deploymentApproved, false);
});

test('keeps the Spanish billón interpretation distinct without rounding', () => {
  const plan = planDistribution('42000000000000');
  assert.equal(plan.operatorInitiallyUnlocked, '2100000000000');
  assert.equal(plan.purchaseOnlyInventory, '39900000000000');
  assert.equal(BigInt(plan.operatorInitiallyUnlocked) + BigInt(plan.purchaseOnlyInventory), BigInt(plan.supply));
});

test('requires an explicit unambiguous whole supply', () => {
  for (const value of ['', '42 billones', '42e9', '0', '-20', '21', undefined]) {
    assert.throws(() => planDistribution(value));
  }
});
