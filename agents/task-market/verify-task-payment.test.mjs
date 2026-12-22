import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AJOP, verifyTaskPayment, recordPayment } from './verify-task-payment.mjs';
const payer='0x1111111111111111111111111111111111111111', recipient='0x2222222222222222222222222222222222222222';
const tx='0x'+'a'.repeat(64), block='0x'+'b'.repeat(64);
const w=n=>'0x'+BigInt(n).toString(16).padStart(64,'0'), a=s=>'0x'+s.slice(2).padStart(64,'0');
const topic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
function mock(finalized='0x70') { return async(_url,options)=>{
  const {method,params}=JSON.parse(options.body);
  const receipt={status:'0x1',transactionHash:tx,blockNumber:'0x64',blockHash:block,
    logs:[{address:AJOP,transactionHash:tx,blockHash:block,topics:[topic,a(payer),a(recipient)],data:w(100n*10n**18n)}]};
  const results={eth_chainId:'0x2105',eth_getTransactionByHash:{hash:tx},eth_getTransactionReceipt:receipt,
    eth_blockNumber:'0x70',eth_call:w(18)};
  const result=method==='eth_getBlockByNumber' ? (params[0]==='finalized'?{number:finalized}:{hash:block}) : results[method];
  return new Response(JSON.stringify({jsonrpc:'2.0',result}),{status:200});
};}
const input={rpcUrl:'https://rpc.example',txHash:tx,recipient,payer,amount:'100',order:'task-1'};
test('verifies finalized AJOP payment and rejects wrong payer or finality',async()=>{
  assert.equal((await verifyTaskPayment(input,mock())).status,'verified');
  assert.equal((await verifyTaskPayment({...input,payer:'0x3333333333333333333333333333333333333333'},mock())).code,'payer_mismatch');
  assert.equal((await verifyTaskPayment(input,mock('0x63'))).status,'pending');
});
test('prevents reuse of a transaction or order',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'ajop-task-test-'));
  try {
    const file=path.join(dir,'ledger.jsonl'), result=await verifyTaskPayment(input,mock());
    await recordPayment(file,result);
    await assert.rejects(recordPayment(file,{...result,order:'task-2'}),/already recorded/);
    await assert.rejects(recordPayment(file,{...result,transactionHash:'0x'+'c'.repeat(64)}),/already recorded/);
    assert.equal((await readFile(file,'utf8')).trim().split('\n').length,1);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
