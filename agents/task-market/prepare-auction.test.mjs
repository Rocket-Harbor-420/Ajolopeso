import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, parseAbi, keccak256 } from 'viem';
import { buildTransactions, verifyAuctionForOpening } from './prepare-auction.mjs';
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

test('checks finalized runtime and live intake before preparing token approvals', async () => {
  const code = '0x6000', hash = keccak256(code);
  const mock = (override={}) => ({
    async getChainId() { return 8453; },
    async getBlock({blockTag}={}) { return blockTag ? {number:73655947n,hash:'0xab'} : {timestamp:10000n}; },
    async getBytecode() { return code; },
    async readContract({functionName}) { return ({
      ajop:'0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B',
      usdc:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      sale:'0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6',intakePaused:false,
    })[functionName]; }, ...override,
  });
  assert.equal((await verifyAuctionForOpening(mock(),address,hash)).timestamp,10000n);
  for (const c of [mock({async getChainId(){return 1;}}),mock({async getBytecode(){return '0x6001';}}),
    mock({async getBlock(){return {number:1n,hash:'0xab'};}}),mock({async readContract(){return true;}})]) {
    await assert.rejects(verifyAuctionForOpening(c,address,hash));
  }
  const paused = mock(), read = paused.readContract;
  paused.readContract = async r => r.functionName === 'intakePaused' ? true : read(r);
  await assert.rejects(verifyAuctionForOpening(paused,address,hash),/paused/);
});
