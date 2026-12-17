import test from 'node:test';
import assert from 'node:assert/strict';
import { connectBasePayer } from './connect.mjs';

test('requests account access only on Base and checks the chain again', async () => {
  const calls = [];
  const provider = { async request({ method }) {
    calls.push(method);
    return method === 'eth_chainId' ? '0x2105' : ['0x' + '1'.repeat(40)];
  } };
  assert.deepEqual(await connectBasePayer(provider), { chainId: 8453, payer: '0x' + '1'.repeat(40) });
  assert.deepEqual(calls, ['eth_chainId', 'eth_requestAccounts', 'eth_chainId']);
});

test('refuses wrong network and a network change during connection', async () => {
  const calls = [];
  await assert.rejects(connectBasePayer({ async request({ method }) { calls.push(method); return '0x1'; } }), /Select Base/);
  assert.deepEqual(calls, ['eth_chainId']);
  let chainReads = 0;
  await assert.rejects(connectBasePayer({ async request({ method }) {
    if (method === 'eth_chainId') return ++chainReads === 1 ? '0x2105' : '0x1';
    return ['0x' + '1'.repeat(40)];
  } }), /Network changed/);
});

test('rejects missing and zero accounts', async () => {
  for (const accounts of [[], ['0x' + '0'.repeat(40)], ['bad']]) {
    await assert.rejects(connectBasePayer({ async request({ method }) {
      return method === 'eth_chainId' ? '0x2105' : accounts;
    } }), /valid account/);
  }
});
