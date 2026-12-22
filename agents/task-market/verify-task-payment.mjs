import { verifyPayment, parseUnits } from '../../products/evm-receipt-verifier/verify-evm-payment.mjs';
import { open, readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const AJOP = '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B';
const addr = /^0x[0-9a-f]{40}$/i, hash = /^0x[0-9a-f]{64}$/i;
const transfer = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export async function verifyTaskPayment({rpcUrl,txHash,recipient,payer,amount,order}, fetchImpl=fetch) {
  if(!/^https:\/\//i.test(rpcUrl ?? '') || !hash.test(txHash ?? '') || !addr.test(recipient ?? '') ||
      !addr.test(payer ?? '') || payer.toLowerCase()===recipient.toLowerCase() ||
      !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(order ?? '')) throw Error('Invalid payment parameters');
  const expectedAmount=parseUnits(amount,18);
  const result=await verifyPayment({rpcUrl,txHash,chainId:8453,recipient,amount,asset:'token',
    tokenAddress:AJOP,tokenDecimals:18,expectedAmount,confirmations:12},fetchImpl);
  if(result.status!=='verified') return result;
  let id=0;
  async function rpc(method,params) {
    const r=await fetchImpl(rpcUrl,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('RPC HTTP '+r.status);const j=await r.json();
    if(j.error || !Object.hasOwn(j,'result'))throw Error('RPC unavailable');return j.result;
  }
  const [receipt,finalized]=await Promise.all([rpc('eth_getTransactionReceipt',[txHash]),rpc('eth_getBlockByNumber',['finalized',false])]);
  if(!receipt || receipt.status!=='0x1' || receipt.transactionHash?.toLowerCase()!==txHash.toLowerCase() ||
      !finalized?.number || BigInt(receipt.blockNumber)>BigInt(finalized.number)) return {status:'pending',code:'not_finalized'};
  let paid=0n;
  for(const log of receipt.logs ?? []) {
    if(log.removed || log.transactionHash?.toLowerCase()!==txHash.toLowerCase() || log.blockHash!==receipt.blockHash ||
        log.address?.toLowerCase()!==AJOP.toLowerCase() || log.topics?.length!==3 ||
        log.topics[0]?.toLowerCase()!==transfer || !hash.test(log.data ?? '')) continue;
    const from='0x'+log.topics[1].slice(-40),to='0x'+log.topics[2].slice(-40);
    if(from.toLowerCase()===payer.toLowerCase() && to.toLowerCase()===recipient.toLowerCase())paid+=BigInt(log.data);
  }
  if(paid!==expectedAmount) return {status:'rejected',code:'payer_mismatch'};
  return {...result,order,payer,finalizedBlock:BigInt(finalized.number).toString(),
    recordedAt:new Date().toISOString(),duplicateHashCheck:'required before recording'};
}

// A single transaction may settle only one task. Use a lock so concurrent writers cannot reuse it.
export async function recordPayment(ledger, result) {
  if(result.status!=='verified' || !result.finalizedBlock || !hash.test(result.transactionHash ?? '')) throw Error('Only finalized payments can be recorded');
  const file=resolve(ledger), lock=file+'.lock';
  const guard=await open(lock,'wx');
  try {
    let content='';try{content=await readFile(file,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
    const rows=content.split('\n').filter(Boolean).map(line=>JSON.parse(line));
    if(rows.some(r=>r.chainId===result.chainId && r.transactionHash.toLowerCase()===result.transactionHash.toLowerCase())) throw Error('Transaction already recorded');
    if(rows.some(r=>r.order===result.order)) throw Error('Order already recorded');
    const out=await open(file,'a');try{await out.writeFile(JSON.stringify({...result,duplicateHashCheck:'passed'})+'\n');await out.sync();}finally{await out.close();}
  } finally {await guard.close();await unlink(lock);}
}

async function main(){
  const args=process.argv.slice(2), values={};
  for(let i=0;i<args.length;i++){const k=args[i];if(!['--rpc','--tx','--recipient','--payer','--amount','--order','--ledger'].includes(k)||values[k]||!args[i+1])throw Error('Invalid arguments');values[k]=args[++i];}
  const result=await verifyTaskPayment({rpcUrl:values['--rpc'],txHash:values['--tx'],recipient:values['--recipient'],
    payer:values['--payer'],amount:values['--amount'],order:values['--order']});
  if(values['--ledger'] && result.status==='verified')await recordPayment(values['--ledger'],result);
  console.log(JSON.stringify(result,null,2));if(result.status!=='verified')process.exitCode=2;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) main().catch(e=>{console.error(e.message);process.exitCode=1;});
