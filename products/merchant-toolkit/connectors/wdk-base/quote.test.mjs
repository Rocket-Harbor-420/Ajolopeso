import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_USDC, quoteBaseUsdcPayment } from './quote.mjs';

const input = {
  payer: '0x1111111111111111111111111111111111111111',
  recipient: '0x2222222222222222222222222222222222222222',
  amountAtomic: '2500000', rpcUrl: 'https://rpc.example.test/private-key',
};
const chainResponse = () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x2105' }));

test('uses a read-only WDK account and returns a non-settlement quote', async () => {
  let constructorArgs, token, transfer;
  class ReadOnly {
    constructor(...args) { constructorArgs = args; }
    async getTokenBalance(t) { token = t; return 3000000n; }
    async quoteTransfer(t) { transfer = t; return { fee: 1234n }; }
  }
  const result = await quoteBaseUsdcPayment(input, { fetchImpl: async (_url, init) => {
    assert.equal(JSON.parse(init.body).method, 'eth_chainId');
    return chainResponse();
  }, WalletAccount: ReadOnly });
  assert.deepEqual(constructorArgs, [input.payer, { provider: input.rpcUrl, chainId: 8453 }]);
  assert.equal(token, BASE_USDC);
  assert.deepEqual(transfer, { token: BASE_USDC, recipient: input.recipient, amount: 2500000n });
  assert.equal(result.sufficientTokenBalance, true);
  assert.equal(result.executionFeeEstimateWei, '1234');
  assert.equal(result.quoteStatus, 'estimated');
  assert.equal(result.settlementVerified, false);
  assert.ok(!JSON.stringify(result).includes('private-key'));
});

test('rejects invalid amounts, addresses and insecure URLs before any network request', async () => {
  const deps = { fetchImpl: () => { throw new Error('unexpected request'); } };
  for (const change of [{ amountAtomic: '0' }, { amountAtomic: '-1' }, { amountAtomic: (1n << 256n).toString() },
    { payer: input.recipient }, { recipient: '0x' + '0'.repeat(40) }, { rpcUrl: 'http://example.test' },
    { rpcUrl: 'https://user:secret@example.test' }]) {
    await assert.rejects(quoteBaseUsdcPayment({ ...input, ...change }, deps), TypeError);
  }
});

test('fails closed on wrong chain or unavailable RPC without exposing the endpoint', async () => {
  for (const fetchImpl of [async () => new Response('{"jsonrpc":"2.0","id":1,"result":"0x1"}'),
    async () => { throw new Error(input.rpcUrl); }]) {
    await assert.rejects(quoteBaseUsdcPayment(input, { fetchImpl }), /^Error: RPC did not confirm Base mainnet\.$/);
  }
});

test('reports insufficient balance and sanitizes WDK failures', async () => {
  class ReadOnly {
    async getTokenBalance() { return 1n; }
    async quoteTransfer() { return { fee: 0n }; }
  }
  const deps = { fetchImpl: async () => chainResponse(), WalletAccount: ReadOnly };
  const result = await quoteBaseUsdcPayment(input, deps);
  assert.equal(result.sufficientTokenBalance, false);
  assert.equal(result.quoteStatus, 'insufficient_token_balance');
  assert.equal(result.executionFeeEstimateWei, null);
  class Broken { constructor() { throw new Error(input.rpcUrl); } }
  await assert.rejects(quoteBaseUsdcPayment(input, { ...deps, WalletAccount: Broken }),
    /^Error: WDK could not obtain a read-only balance and fee estimate\.$/);
});
