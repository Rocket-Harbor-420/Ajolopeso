import fs from 'node:fs';
import { TOKEN, USDC, SALE, CREATION_HASH, RUNTIME_HASH } from './auction-deployment-constants.mjs';
import { pathToFileURL } from 'node:url';
import { createPublicClient, http, getAddress, isAddress, getContractAddress, keccak256, encodeDeployData, encodeFunctionData, parseAbi } from 'viem';
import { base } from 'viem/chains';
import { compileAuction } from './estimate-auction-deployment.mjs';

const ZERO = '0x0000000000000000000000000000000000000000';
const same = (a,b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const validAddress = a => isAddress(a ?? '') && !same(a,ZERO);
const abi = [
  ...['ajop','usdc','sale','guardian','pendingGuardian'].map(name => ({type:'function',name,stateMutability:'view',inputs:[],outputs:[{type:'address'}]})),
  {type:'function',name:'intakePaused',stateMutability:'view',inputs:[],outputs:[{type:'bool'}]},
];
const saleAbi = ['token','USDC'].map(name => ({type:'function',name,stateMutability:'view',inputs:[],outputs:[{type:'address'}]}));

// All RPC operations are read-only. A receipt is accepted only after both providers
// agree on the creation and on a common finalized state.
export async function verifyDeployment({clients,hash,guardian,expected = {
  creationHash:CREATION_HASH,runtimeHash:RUNTIME_HASH,
  tokenHash:JSON.parse(fs.readFileSync('docs/launch/ajop-direct-base-deployment-20261222.json','utf8')).launch.codeHashes.token,
  saleHash:JSON.parse(fs.readFileSync('docs/launch/ajop-direct-base-deployment-20261222.json','utf8')).launch.codeHashes.sale,
}}) {
  if (!Array.isArray(clients) || clients.length !== 2 || clients[0] === clients[1] ||
      !/^0x[0-9a-f]{64}$/i.test(hash ?? '') || !validAddress(guardian)) throw Error('Invalid verification inputs');
  const observations = await Promise.all(clients.map(async client => {
    if (await client.getChainId() !== 8453) throw Error('Base mainnet required');
    const [receipt,tx,finalized] = await Promise.all([
      client.getTransactionReceipt({hash}),client.getTransaction({hash}),client.getBlock({blockTag:'finalized'})
    ]);
    if (receipt.status !== 'success' || !validAddress(receipt.contractAddress) || tx.to !== null ||
        tx.value !== 0n || tx.chainId !== 8453 || !same(tx.hash,hash) || !same(receipt.transactionHash,hash) ||
        tx.blockNumber == null || tx.blockNumber !== receipt.blockNumber || !same(tx.blockHash,receipt.blockHash) ||
        finalized.number == null || finalized.number < receipt.blockNumber ||
        keccak256(tx.input) !== expected.creationHash ||
        !same(getContractAddress({from:tx.from,nonce:BigInt(tx.nonce)}),receipt.contractAddress))
      throw Error('Invalid or unfinalized creation');
    const block = await client.getBlock({blockNumber:receipt.blockNumber});
    if (!same(block.hash,receipt.blockHash)) throw Error('Noncanonical creation receipt');
    return {receipt,tx,finalized};
  }));
  const [a,b] = observations;
  if (!same(a.receipt.contractAddress,b.receipt.contractAddress) || !same(a.receipt.blockHash,b.receipt.blockHash) ||
      a.receipt.blockNumber !== b.receipt.blockNumber || !same(a.tx.from,b.tx.from) || a.tx.nonce !== b.tx.nonce)
    throw Error('Creation providers disagree');
  const height = a.finalized.number < b.finalized.number ? a.finalized.number : b.finalized.number;
  const blocks = await Promise.all(clients.map(c => c.getBlock({blockNumber:height})));
  if (!blocks[0].hash || !same(blocks[0].hash,blocks[1].hash)) throw Error('Finalized providers disagree');
  const address = getAddress(a.receipt.contractAddress);
  const states = await Promise.all(clients.map(async client => {
    const codes = await Promise.all([address,TOKEN,USDC,SALE].map(address => client.getBytecode({address,blockNumber:height})));
    if (codes.some(code => !code || code === '0x')) throw Error('Missing contract code');
    const hashes = codes.map(code => keccak256(code));
    if (!same(hashes[0],expected.runtimeHash) || !same(hashes[1],expected.tokenHash) ||
        !same(hashes[3],expected.saleHash)) throw Error('Contract code mismatch');
    const values = await Promise.all(abi.map(({name:functionName}) =>
      client.readContract({address,abi,functionName,blockNumber:height})));
    const [ajop,usdc,sale,actualGuardian,pending,paused] = values;
    if (!same(ajop,TOKEN) || !same(usdc,USDC) || !same(sale,SALE) || !same(actualGuardian,guardian) ||
        !same(pending,ZERO) || paused !== true) throw Error('Unexpected dependencies or guardian state');
    const saleValues = await Promise.all(['token','USDC'].map(functionName =>
      client.readContract({address:SALE,abi:saleAbi,functionName,blockNumber:height})));
    if (!same(saleValues[0],TOKEN) || !same(saleValues[1],USDC)) throw Error('Sale dependencies mismatch');
    return hashes;
  }));
  if (states[0].some((hash,i) => !same(hash,states[1][i]))) throw Error('Dependency providers disagree');
  return {observedAt:new Date().toISOString(),chainId:8453,transactionHash:hash,creationBlock:String(a.receipt.blockNumber),
    creationBlockHash:a.receipt.blockHash,finalizedBlock:String(height),finalizedBlockHash:blocks[0].hash,
    deployer:getAddress(a.tx.from),guardian:getAddress(guardian),intakePaused:true,
    creationDataHash:expected.creationHash,codeHashes:{auction:expected.runtimeHash,ajop:states[0][1],usdc:states[0][2],sale:states[0][3]},
    candidateConfig:{enabled:false,chainId:8453,auction:address,ajop:TOKEN,usdc:USDC,sale:SALE,runtimeCodeHash:expected.runtimeHash},
    activationCall:{to:address,authorizedGuardian:getAddress(guardian),value:'0x0',
      data:encodeFunctionData({abi:parseAbi(['function setIntakePaused(bool paused)']),functionName:'setIntakePaused',args:[false]}),
      requiresSeparateApproval:true},
    signed:false,broadcast:false};
}

async function main(args) {
  const opts = {};
  for (let i=0;i<args.length;i+=2) {
    if (!['--tx','--guardian','--rpc-a','--rpc-b'].includes(args[i]) || !args[i+1] || opts[args[i]])
      throw Error('Usage: --tx HASH --guardian ADDRESS --rpc-a HTTPS_URL --rpc-b HTTPS_URL');
    opts[args[i]]=args[i+1];
  }
  const urls = [opts['--rpc-a'],opts['--rpc-b']].map(s => {
    const u = new URL(s);
    if (u.protocol !== 'https:' || u.username || u.password) throw Error('HTTPS RPC required');
    return u;
  });
  if (urls[0].hostname === urls[1].hostname) throw Error('Two different RPC hosts required');
  const artifact = compileAuction();
  const data = encodeDeployData({abi:artifact.abi,bytecode:'0x'+artifact.evm.bytecode.object,args:[TOKEN,USDC,SALE]});
  if (keccak256(data) !== CREATION_HASH) throw Error('Local creation build mismatch');
  const clients = urls.map(url => createPublicClient({chain:base,transport:http(url.href,{timeout:20000,retryCount:1})}));
  return verifyDeployment({clients,hash:opts['--tx'],guardian:opts['--guardian']});
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)),null,2)); }
  catch (e) {
    console.error(/https?:|request|authorization|api.?key/i.test(e.message) ? 'RPC verification unavailable' : e.shortMessage ?? e.message);
    process.exitCode=1;
  }
}
