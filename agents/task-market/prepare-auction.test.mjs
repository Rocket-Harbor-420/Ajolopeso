import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, parseAbi } from 'viem';
import { buildTransactions } from './prepare-auction.mjs';
const address = '0x1111111111111111111111111111111111111111';
const params = {auction:address,resolver:'0x2222222222222222222222222222222222222222',termsHash:`0x${'ab'.repeat(32)}`,
  now:10000n,bidDeadline:20000n,workDuration:3600n,amount:1000000n,asset:'usdc',quote:100n*10n**18n};
test('prepares exact USDC approval and bounded atomic opening', () => {
  const [approval,open] = buildTransactions(params);
  const a = decodeFunctionData({abi:parseAbi(['function approve(address,uint256) returns (bool)']),data:approval.data});
  assert.deepEqual(a.args,[address,1000000n]);
  const o = decodeFunctionData({abi:parseAbi(['function openWithUsdc(uint256,uint256,uint256,address,bytes32,uint256,uint256) returns (uint256)']),data:open.data});
  assert.equal(o.args[1],params.quote);
  assert.equal(o.args[2],10600n);
  assert.equal(open.to,address);
  assert.equal(open.chainId,'0x2105');
});
test('rejects invalid terms, time and USDC lot sizes', () => {
  for (const override of [{amount:1n},{quote:0n},{workDuration:1n},{bidDeadline:10001n},{termsHash:`0x${'00'.repeat(32)}`}]) {
    assert.throws(()=>buildTransactions({...params,...override}));
  }
});
