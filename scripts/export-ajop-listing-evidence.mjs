import { pathToFileURL } from 'node:url';
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, getAddress, keccak256, parseAbi } from 'viem';

const ABI = parseAbi([
  'function token() view returns (address)', 'function sale() view returns (address)',
  'function liquidity() view returns (address)', 'function budget() view returns (address)',
  'function proceeds() view returns (address)', 'function name() view returns (string)',
  'function symbol() view returns (string)', 'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)', 'function MAX_SUPPLY() view returns (uint256)',
  'event Launched(address indexed token, address indexed sale, address liquidity, address budget, address proceeds)'
]);
const ZERO = '0x' + '0'.repeat(40);
const MAX = 42_000_000_000_000n * 10n ** 18n;
const equal = (a,b) => String(a).toLowerCase() === String(b).toLowerCase();
export function validateMetadata({ name, symbol, decimals, supply, maxSupply }) {
  if (name !== 'Ajolopeso' || symbol !== 'AJOP' || decimals !== 18 || BigInt(maxSupply) !== MAX ||
      BigInt(supply) < MAX / 10n || BigInt(supply) > MAX) throw Error('unexpected_token_metadata');
}

// Reads finalized state only. Runtime hashes are observations, not a source-code attestation.
export async function exportListing({ coordinator, launchHash, urls }, fetchImpl = fetch) {
  const target = getAddress(coordinator);
  if (equal(target,ZERO) || !Array.isArray(urls) || urls.length !== 2 ||
      urls.some(u => { try { const p=new URL(u); return p.protocol!=='https:' || !!(p.username||p.password||p.hash); } catch { return true; } }) ||
      new Set(urls.map(u=>new URL(u).origin)).size !== 2) throw Error('two_https_origins_required');
  if (launchHash && !/^0x[0-9a-f]{64}$/i.test(launchHash)) throw Error('invalid_launch_hash');
  let id=0;
  async function rpc(url,method,params) {
    const requestId=++id;
    const response=await fetchImpl(url,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}),signal:AbortSignal.timeout(15000)});
    const body=await response.json();
    if (!response.ok || body.id!==requestId || body.error || !Object.hasOwn(body,'result')) throw Error('rpc_failed_'+method);
    return body.result;
  }
  const heads=await Promise.all(urls.map(async url=>{
    const [chain,head]=await Promise.all([rpc(url,'eth_chainId',[]),rpc(url,'eth_getBlockByNumber',['finalized',false])]);
    if (BigInt(chain)!==8453n || !head?.number) throw Error('base_finality_required');
    return BigInt(head.number);
  }));
  const height=heads[0]<heads[1]?heads[0]:heads[1], block='0x'+height.toString(16);
  async function inspect(url) {
    const header=await rpc(url,'eth_getBlockByNumber',[block,false]);
    if (!/^0x[0-9a-f]{64}$/i.test(header?.hash??'') || BigInt(header.number)!==height) throw Error('invalid_block');
    const coordinatorCode=await rpc(url,'eth_getCode',[target,block]);
    if (!/^0x(?:[0-9a-f]{2})+$/i.test(coordinatorCode??'')) throw Error('missing_code_coordinator');
    const coordinatorCodeHash=keccak256(coordinatorCode);
    const read=async(to,name)=>decodeFunctionResult({abi:ABI,functionName:name,data:await rpc(url,'eth_call',
      [{to,data:encodeFunctionData({abi:ABI,functionName:name})},block])});
    const roles={};
    for (const key of ['token','sale','liquidity','budget','proceeds']) roles[key]=await read(target,key);
    if (Object.values(roles).every(v=>equal(v,ZERO))) {
      if (launchHash) throw Error('launch_not_finalized');
      return {blockHash:header.hash,coordinatorCodeHash,state:'coordinator_only',roles};
    }
    if (Object.values(roles).some(v=>equal(v,ZERO))) throw Error('partial_launch_state');
    const hashes={};
    for (const [key,addr] of Object.entries(roles)) {
      const code=await rpc(url,'eth_getCode',[addr,block]);
      if (!/^0x(?:[0-9a-f]{2})+$/i.test(code??'')) throw Error('missing_code_'+key);
      hashes[key]=keccak256(code);
    }
    if (!equal(await read(roles.token,'sale'),roles.sale) || !equal(await read(roles.sale,'token'),roles.token)) throw Error('sale_link_mismatch');
    const metadata={name:await read(roles.token,'name'),symbol:await read(roles.token,'symbol'),
      decimals:await read(roles.token,'decimals'),supply:String(await read(roles.token,'totalSupply')),
      maxSupply:String(await read(roles.token,'MAX_SUPPLY'))};
    validateMetadata(metadata);
    let receiptVerified=false;
    if (launchHash) {
      const receipt=await rpc(url,'eth_getTransactionReceipt',[launchHash]);
      if (!receipt || receipt.status!=='0x1' || !equal(receipt.transactionHash,launchHash) || !equal(receipt.to,target) || BigInt(receipt.blockNumber)>height) throw Error('invalid_launch_receipt');
      const creationBlock=await rpc(url,'eth_getBlockByNumber',[receipt.blockNumber,false]);
      if (!equal(creationBlock?.hash,receipt.blockHash)) throw Error('launch_block_mismatch');
      const events=receipt.logs.filter(l=>equal(l.address,target)).flatMap(l=>{
        try { const e=decodeEventLog({abi:ABI,data:l.data,topics:l.topics,strict:true}); return e.eventName==='Launched'?[e.args]:[]; } catch { return []; }
      });
      if (events.length!==1 || Object.keys(roles).some(k=>!equal(events[0][k],roles[k]))) throw Error('launch_event_mismatch');
      receiptVerified=true;
    }
    return {blockHash:header.hash,coordinatorCodeHash,state:receiptVerified?'launch_receipt_observed':'contracts_observed_receipt_pending',roles,metadata,codeHashes:hashes,receiptVerified};
  }
  const [a,b]=await Promise.all(urls.map(inspect));
  if (JSON.stringify(a)!==JSON.stringify(b)) throw Error('rpc_state_disagreement');
  return {observedAt:new Date().toISOString(),chainId:8453,finalizedBlock:height.toString(),coordinator:target,
    launchHash:launchHash||null,...a,sourceMatch:'not_checked',marketCap:null,circulatingSupply:null,
    limitations:['No market price or circulating supply inferred.','Verify runtime against source and complete the production monitor before submitting a listing.'],signed:false,broadcast:false};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const result=await exportListing({coordinator:process.argv[2]||'0x163665C04D4355dB1424d480e19417a0Ac97f2AB',
      launchHash:process.argv[3],urls:[process.env.BASE_MAINNET_RPC_URL,process.env.BASE_MAINNET_RPC_FALLBACK_URL]});
    console.log(JSON.stringify(result,null,2));
  } catch (error) {console.error(JSON.stringify({error:error.message,signed:false,broadcast:false}));process.exitCode=1;}
}
