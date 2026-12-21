import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, encodeFunctionResult, encodeEventTopics, encodeAbiParameters, parseAbi } from 'viem';
import { exportListing, validateMetadata } from './export-ajop-listing-evidence.mjs';

const abi=parseAbi(['function token() view returns (address)','function sale() view returns (address)',
  'function liquidity() view returns (address)','function budget() view returns (address)','function proceeds() view returns (address)',
  'function name() view returns (string)','function symbol() view returns (string)','function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)','function MAX_SUPPLY() view returns (uint256)',
  'event Launched(address indexed token, address indexed sale, address liquidity, address budget, address proceeds)']);
const addr=n=>'0x'+String(n).repeat(40), hash='0x'+'a'.repeat(64), tx='0x'+'b'.repeat(64);
const urls=['https://one.example','https://two.example'];
function mock(launched=false,badReceipt=false) {
  const roles={token:addr(2),sale:addr(3),liquidity:addr(4),budget:addr(5),proceeds:addr(6)};
  return async (_url,opts)=>{
    const q=JSON.parse(opts.body); let result;
    if(q.method==='eth_chainId') result='0x2105';
    else if(q.method==='eth_getBlockByNumber') result={number:'0x10',hash};
    else if(q.method==='eth_getCode') result='0x6000';
    else if(q.method==='eth_getTransactionReceipt') {
      const topics=encodeEventTopics({abi,eventName:'Launched',args:{token:roles.token,sale:roles.sale}});
      const data=encodeAbiParameters([{type:'address'},{type:'address'},{type:'address'}],[roles.liquidity,roles.budget,roles.proceeds]);
      result={transactionHash:tx,status:badReceipt?'0x0':'0x1',to:addr(1),blockNumber:'0x10',blockHash:hash,logs:[{address:addr(1),topics,data}]};
    } else if(q.method==='eth_call') {
      const [{to,data}]=q.params; const {functionName}=decodeFunctionData({abi,data});
      const values=to.toLowerCase()===addr(1)?Object.fromEntries(Object.keys(roles).map(k=>[k,launched?roles[k]:addr(0)])):
        {sale:roles.sale,token:roles.token,name:'Ajolopeso',symbol:'AJOP',decimals:18,totalSupply:4_200_000_000_000n*10n**18n,MAX_SUPPLY:42_000_000_000_000n*10n**18n};
      result=encodeFunctionResult({abi,functionName,result:values[functionName]});
    } else throw Error('Unexpected method');
    return {ok:true,json:async()=>({jsonrpc:'2.0',id:q.id,result})};
  };
}
test('coordinator only never implies a token',async()=>{
  const r=await exportListing({coordinator:addr(1),urls},mock());
  assert.equal(r.state,'coordinator_only'); assert.equal(r.marketCap,null);
  await assert.rejects(exportListing({coordinator:addr(1),launchHash:tx,urls},mock()),/launch_not_finalized/);
});
test('finalized launch event and metadata are checked',async()=>{
  const r=await exportListing({coordinator:addr(1),launchHash:tx,urls},mock(true));
  assert.equal(r.state,'launch_receipt_observed'); assert.equal(r.metadata.symbol,'AJOP'); assert.equal(r.receiptVerified,true);
});
test('reject failed receipt and invalid metadata',async()=>{
  await assert.rejects(exportListing({coordinator:addr(1),launchHash:tx,urls},mock(true,true)),/invalid_launch_receipt/);
  assert.throws(()=>validateMetadata({name:'Other',symbol:'AJOP',decimals:18,supply:1,maxSupply:1}),/unexpected_token_metadata/);
});
