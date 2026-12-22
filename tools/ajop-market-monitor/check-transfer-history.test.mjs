import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, history } from './check-transfer-history.mjs';

const zero = '0x' + '0'.repeat(64);
const a = '0x' + '0'.repeat(24) + '1'.repeat(40);
const b = '0x' + '0'.repeat(24) + '2'.repeat(40);
const hash = '0x' + 'a'.repeat(64);
const base = {
  address: '0x0b4240bf0fbb03e5860a0ca5f9305f72a8a4395b',
  topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', a, b],
  data: '0x' + '0'.repeat(63) + '1', transactionHash: hash,
  blockHash: hash, blockNumber: '0x10', logIndex: '0x0'
};
test('distinguishes issuance, burns and transfers', () => {
  assert.equal(classify(base).kind, 'transfer');
  assert.equal(classify({ ...base, topics: [base.topics[0], zero, b] }).kind, 'mint');
  assert.equal(classify({ ...base, topics: [base.topics[0], a, zero] }).kind, 'burn');
  assert.equal(classify(base).amountAtomic, '1');
});
test('rejects malformed or removed events and invalid ranges', async () => {
  assert.throws(() => classify({ ...base, removed: true }));
  assert.throws(() => classify({ ...base, address: '0x1234' }));
  assert.throws(() => classify({ ...base, topics: [base.topics[0], zero, zero] }));
  await assert.rejects(history(10, 9), /invalid_range/);
});
