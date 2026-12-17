import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewArcMainnetOrder } from './arc-mainnet-order-review.js';
import { ARC_USDC_SYSTEM_EMITTER, ARC_USDC_ERC20 } from './arc-usdc-inspector.js';

const hash = '0x' + 'a'.repeat(64), blockHash = '0x' + 'b'.repeat(64);
const payer = '0x' + '1'.repeat(40), recipient = '0x' + '2'.repeat(40);
const topic = a => '0x' + '0'.repeat(24) + a.slice(2);
const log = { address: ARC_USDC_SYSTEM_EMITTER, transactionHash: hash, logIndex: '0x1',
  topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', topic(payer), topic(recipient)],
  data: '0x' + (1250000000000000000n).toString(16).padStart(64, '0') };
const order = { orderId: 'order_123', transactionHash: hash, recipient, payer, amountAtomic6: '1250000' };
const rpcUrls = ['https://one.example', 'https://two.example'];

function mock({ chain = '0x13b2', finalized = true, disagree = false, logs = [log, { ...log, address: ARC_USDC_ERC20 }] } = {}) {
  return async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    const block = disagree && url.includes('two.example') ? '0x' + 'c'.repeat(64) : blockHash;
    const result = method === 'eth_chainId' ? chain : method === 'eth_getTransactionReceipt'
      ? { transactionHash: hash, status: '0x1', blockHash: block, blockNumber: '0x10', logs }
      : params[0] === 'finalized' ? { number: finalized ? '0x12' : '0xf' }
      : { number: '0x10', hash: block };
    return { ok: true, json: async () => ({ result }) };
  };
}
const review = (overrides, fetchImpl) => reviewArcMainnetOrder({ ...order, ...overrides }, { rpcUrls, fetchImpl });

test('reviews a finalized mainnet receipt without crediting or duplicating the mirror event', async () => {
  const result = await review({}, mock());
  assert.equal(result.state, 'match_candidate');
  assert.equal(result.chainId, 5042);
  assert.equal(result.receiptKey, `5042:${hash}:1`);
  assert.equal(result.credited, false);
});

test('requires payer, distinct recipients and independent RPC origins before querying', async () => {
  await assert.rejects(review({ payer: null }, mock()), /invalid_order/);
  await assert.rejects(review({ payer: recipient }, mock()), /invalid_order/);
  await assert.rejects(reviewArcMainnetOrder(order, { rpcUrls: ['https://one.example/a', 'https://one.example/b'] }), /distinct/);
});

test('fails closed for wrong chain, disagreement, unfinalized, mismatch and ambiguity', async () => {
  assert.equal((await review({}, mock({ chain: '0x4cef52' }))).state, 'inconclusive');
  assert.equal((await review({}, mock({ disagree: true }))).state, 'inconclusive');
  assert.equal((await review({}, mock({ finalized: false }))).state, 'finality_pending');
  assert.equal((await review({ amountAtomic6: '1250001' }, mock())).state, 'mismatch');
  assert.equal((await review({}, mock({ logs: [log, { ...log, logIndex: '0x2' }] }))).state, 'ambiguous');
});
