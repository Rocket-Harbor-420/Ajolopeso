import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewArcTestnetOrder } from './arc-testnet-order-review.js';
import { ARC_USDC_SYSTEM_EMITTER, ARC_USDC_ERC20 } from './arc-usdc-inspector.js';

const hash = '0x' + 'a'.repeat(64), blockHash = '0x' + 'b'.repeat(64);
const recipient = '0x' + '2'.repeat(40), payer = '0x' + '1'.repeat(40);
const topic = address => '0x' + '0'.repeat(24) + address.slice(2);
const transfer = { address: ARC_USDC_SYSTEM_EMITTER, transactionHash: hash, logIndex: '0x1',
  topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', topic(payer), topic(recipient)],
  data: '0x' + (1250000000000000000n).toString(16).padStart(64, '0') };
const order = { orderId: 'order_123', transactionHash: hash, recipient, payer, amountAtomic6: '1250000' };
const rpcUrls = ['https://one.example', 'https://two.example'];

function mock({ disagree = false, finalized = true, logs = [transfer, { ...transfer, address: ARC_USDC_ERC20 }] } = {}) {
  return async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    const hashAtBlock = disagree && url.includes('two.example') ? '0x' + 'c'.repeat(64) : blockHash;
    const result = method === 'eth_chainId' ? '0x4cef52' : method === 'eth_getTransactionReceipt'
      ? { transactionHash: hash, status: '0x1', blockHash: hashAtBlock, blockNumber: '0x10', logs }
      : params[0] === 'finalized' ? { number: finalized ? '0x12' : '0xf' }
      : { number: '0x10', hash: hashAtBlock };
    return { ok: true, json: async () => ({ result }) };
  };
}
const review = (overrides, fetchImpl) => reviewArcTestnetOrder({ ...order, ...overrides }, { rpcUrls, fetchImpl });

test('returns one uncredited candidate from two finalized sources without double counting mirror logs', async () => {
  const result = await review({}, mock());
  assert.equal(result.state, 'match_candidate');
  assert.equal(result.credited, false);
  assert.equal(result.receiptKey, `5042002:${hash}:1`);
  assert.equal(result.transfer.amountAtomic18, '1250000000000000000');
});
test('rejects mismatches, ambiguous transfers, provider disagreement and pending finality', async () => {
  assert.equal((await review({ amountAtomic6: '1250001' }, mock())).state, 'mismatch');
  assert.equal((await review({ payer: '0x' + '3'.repeat(40) }, mock())).state, 'mismatch');
  assert.equal((await review({}, mock({ logs: [transfer, { ...transfer, logIndex: '0x2' }] }))).state, 'ambiguous');
  assert.equal((await review({}, mock({ disagree: true }))).state, 'inconclusive');
  assert.equal((await review({}, mock({ finalized: false }))).state, 'finality_pending');
  assert.equal((await review({}, async () => { throw new Error('offline'); })).state, 'inconclusive');
});
test('rejects invalid order and same-origin providers before network access', async () => {
  await assert.rejects(review({ amountAtomic6: '1.25' }, mock()), /invalid_order/);
  await assert.rejects(reviewArcTestnetOrder(order, { rpcUrls: ['https://one.example/a', 'https://one.example/b'] }), /distinct/);
});
