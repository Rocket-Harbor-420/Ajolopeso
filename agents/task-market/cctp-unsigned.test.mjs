import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, parseAbi, padHex, zeroHash } from 'viem';
import { prepareCctpUnsigned, messenger, routes, usdcAtomic } from './cctp-unsigned.mjs';

const sender = '0x1111111111111111111111111111111111111111';
const recipient = '0x2222222222222222222222222222222222222222';
const abi = parseAbi(['function approve(address,uint256) returns (bool)',
  'function depositForBurn(uint256,uint32,bytes32,address,bytes32,uint256,uint32)']);
function fixture(overrides = {}) {
  const state = {chain:42161, balance:10000000n, allowance:0n, decimals:6, code:'0x1234',
    remote:padHex(messenger,{size:32}), block:{number:123n,hash:'0xabc'}, ...overrides};
  const client = {
    getChainId:async()=>state.chain, getBlock:async()=>state.block,
    getBytecode:async()=>state.code,
    readContract:async({functionName,blockNumber})=>{
      assert.equal(blockNumber,123n);
      return ({decimals:state.decimals,balanceOf:state.balance,allowance:state.allowance,
        remoteTokenMessengers:state.remote})[functionName];
    },
  };
  const quoteFees = async opts => {
    assert.deepEqual(opts,{source:'arbitrum',destination:'base',amountUsdc:'2',environment:'mainnet'});
    return {quotes:[{finalityThreshold:2000,estimatedFeeAtomic:'100'}]};
  };
  return {source:'arbitrum',sender,recipient,amountUsdc:'2',maxFeeUsdc:'0.001',client,quoteFees};
}
test('prepares exact approval and standard burn to explicit Base recipient without signing',async()=>{
  const result = await prepareCctpUnsigned(fixture());
  assert.equal(result.transactions.length,2);
  assert.equal(result.signed,false); assert.equal(result.broadcast,false); assert.equal(result.credited,false);
  const [approve,burn] = result.transactions;
  assert.equal(approve.to,routes.arbitrum.usdc);
  assert.deepEqual(decodeFunctionData({abi,data:approve.data}).args,[messenger,2000000n]);
  assert.equal(burn.to,messenger);
  assert.deepEqual(decodeFunctionData({abi,data:burn.data}).args,
    [2000000n,6,padHex(recipient,{size:32}),routes.arbitrum.usdc,zeroHash,1000n,2000]);
});
test('resets partial allowance and skips unnecessary approvals',async()=>{
  const partial = await prepareCctpUnsigned(fixture({allowance:1n}));
  assert.equal(partial.transactions.length,3);
  assert.equal(decodeFunctionData({abi,data:partial.transactions[0].data}).args[1],0n);
  assert.equal((await prepareCctpUnsigned(fixture({allowance:2000000n}))).transactions.length,1);
});
test('rejects invalid routes, addresses, amounts, fees and chain state',async()=>{
  for (const change of [{source:'base'},{sender:'0x0000000000000000000000000000000000000000'},
    {recipient:'bad'},{amountUsdc:'1e3'},{maxFeeUsdc:'2'},{maxFeeUsdc:'0'}])
    await assert.rejects(prepareCctpUnsigned({...fixture(),...change}));
  for (const state of [{chain:1},{balance:1n},{decimals:18},{code:'0x'},
    {remote:zeroHash},{block:{number:null,hash:null}}])
    await assert.rejects(prepareCctpUnsigned(fixture(state)));
  assert.throws(()=>usdcAtomic('0')); assert.throws(()=>usdcAtomic('0.0000001'));
});
