import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData } from 'viem';
import { auctionAbi, validConfig, amountUnits, taskId, hash32, opening, action, calldata, fileHash } from './market.mjs';
const address = '0x1111111111111111111111111111111111111111';
const hash = `0x${'ab'.repeat(32)}`;
const base = {asset:'usdc',amount:'10',resolver:address,termsHash:hash,deadline:20000,workHours:2,now:10000n,quote:1000n};
test('disabled config cannot enable transactions', () => {
  assert.equal(validConfig({enabled:false}),false);
  const config = {enabled:true,chainId:8453,auction:address,ajop:address,usdc:address,sale:address,runtimeCodeHash:hash,rpcUrl:'https://example.org'};
  assert.equal(validConfig(config),true);
  for (const change of [{chainId:1},{auction:null},{runtimeCodeHash:`0x${'00'.repeat(32)}`},{rpcUrl:'http://example.org'}]) {
    assert.equal(validConfig({...config,...change}),false);
  }
});
test('validates amounts, deadlines and USDC lot size', () => {
  assert.equal(amountUnits('1.25',6),1250000n);
  for (const n of ['0','-1','1e9','1.0000001']) assert.throws(()=>amountUnits(n,6));
  for (const p of [{amount:'0.000001'},{deadline:10001},{workHours:721},{quote:0n},{resolver:'0x0'}]) assert.throws(()=>opening({...base,...p}));
  const call = opening(base);
  const decoded = decodeFunctionData({abi:auctionAbi,data:calldata(call)});
  assert.equal(decoded.functionName,'openWithUsdc');
  assert.equal(decoded.args[0],10000000n);
  assert.equal(decoded.args[1],1000n);
  assert.equal(decoded.args[2],10600n);
});
test('encodes each lifecycle action and rejects malformed inputs', () => {
  for (const [kind,data] of [['bid',{id:'1',amount:'2'}],['assign',{id:'1',address}],['submit',{id:'1',hash}],
    ['accept',{id:'1'}],['dispute',{id:'1'}],['resolve',{id:'1',amount:'0'}],['expire',{id:'1'}],['withdraw',{}]]) {
    const decoded = decodeFunctionData({abi:auctionAbi,data:calldata(action(kind,data))});
    assert.equal(decoded.functionName,kind);
  }
  assert.throws(()=>taskId('0')); assert.throws(()=>hash32('0x00'));
  assert.equal(fileHash(new Uint8Array([1,2,3])).length,66);
});
