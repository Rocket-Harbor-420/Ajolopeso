import test from 'node:test';
import assert from 'node:assert/strict';
import { validateInput, verifyPayment } from '../src/verify.mjs';

const recipient = '0x' + '22'.repeat(20);
const transaction = '0x' + '33'.repeat(32);
const blockHash = '0x' + '44'.repeat(32);
const input = { order: 'ORDER-12', recipient, amount: '1000000', transaction };
const transfer = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const token = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
function fixture({ chain = '0x2105', status = '0x1', final = '0x101', canonical = blockHash,
  amount = input.amount, duplicate = false, disagreement = false, sender = '0x' + '11'.repeat(20) } = {}) {
  const log = { address: token, topics: [transfer, '0x' + sender.slice(2).padStart(64, '0'), '0x' + recipient.slice(2).padStart(64, '0')],
    data: '0x' + BigInt(amount).toString(16).padStart(64, '0'), logIndex: '0x0' };
  return async (url, options) => {
    assert.equal(options.method, 'POST');
    const { method, params } = JSON.parse(options.body);
    let result;
    if (method === 'eth_chainId') result = chain;
    else if (method === 'eth_getTransactionReceipt') {
      assert.deepEqual(params, [transaction]);
      result = { transactionHash: transaction, status, blockNumber: '0x100', blockHash,
        logs: duplicate ? [log, log] : [log] };
    } else if (method === 'eth_getBlockByNumber') {
      result = params[0] === 'finalized' ? { number: final } :
        { hash: disagreement && url.includes('publicnode') ? '0x' + '55'.repeat(32) : canonical };
    } else throw new Error('Unexpected method');
    return Response.json({ jsonrpc: '2.0', id: 1, result });
  };
}

test('checks a unique finalized native USDC transfer on both providers', async () => {
  const proof = await verifyPayment(input, fixture());
  assert.equal(proof.chainId, 8453);
  assert.equal(proof.block, '256');
  assert.equal(proof.amount, '1000000');
  assert.equal(proof.logIndex, '0');
});

test('rejects mint events and transfers to the sender itself', async () => {
  for (const sender of ['0x' + '00'.repeat(20), recipient]) {
    await assert.rejects(verifyPayment(input, fixture({ sender })));
  }
});
test('rejects malformed inputs and unsafe amounts', () => {
  for (const bad of [{ amount: '0' }, { amount: '1.2' }, { recipient: '0x' + '00'.repeat(20) },
    { transaction: '0x123' }, { order: '../private' }]) assert.throws(() => validateInput({ ...input, ...bad }));
});
test('rejects wrong chains, failed or unfinalized receipts and ambiguous transfers', async () => {
  for (const settings of [{ chain: '0x1' }, { status: '0x0' }, { final: '0xff' }, { amount: '2' },
    { duplicate: true }, { canonical: '0x' + '55'.repeat(32) }, { disagreement: true }]) {
    await assert.rejects(verifyPayment(input, fixture(settings)));
  }
});
