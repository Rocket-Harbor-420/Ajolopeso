import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import solc from 'solc';
import { createPublicClient, http, encodeDeployData, isAddress, keccak256, formatEther } from 'viem';
import { base } from 'viem/chains';
import { estimateL1Fee, estimateOperatorFee } from 'viem/op-stack';

const TOKEN = '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const SALE = '0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6';

export function compileAuction() {
  const path = 'agents/task-market/contracts/AjopTaskAuction.sol';
  const canonical = path => fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n');
  const input = {language:'Solidity',sources:{[path]:{content:canonical(path)}},
    settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
  const output = JSON.parse(solc.compile(JSON.stringify(input),{import(name) {
    if (!/^@openzeppelin\/contracts\/[\w/.-]+\.sol$/.test(name) || name.includes('..')) return {error:'Unexpected import'};
    try { return {contents:canonical(`node_modules/${name}`)}; } catch { return {error:'Missing import'}; }
  }}));
  const errors = (output.errors ?? []).filter(x=>x.severity === 'error');
  if (errors.length) throw Error(errors.map(x=>x.formattedMessage).join('\n'));
  const artifact = output.contracts[path].AjopTaskAuction;
  if (artifact.evm.bytecode.object.length/2 > 49152 || artifact.evm.deployedBytecode.object.length/2 > 24576) throw Error('EVM size limit exceeded');
  return artifact;
}

async function main() {
  const [from,rpc='https://base-rpc.publicnode.com'] = process.argv.slice(2);
  if (!isAddress(from ?? '') || !/^https:\/\//.test(rpc)) throw Error('Usage: node agents/task-market/estimate-auction-deployment.mjs PUBLIC_SENDER [HTTPS_RPC]');
  const client = createPublicClient({chain:base,transport:http(rpc,{timeout:20000,retryCount:1})});
  if (await client.getChainId() !== 8453) throw Error('Base mainnet required');
  const record = JSON.parse(fs.readFileSync('docs/launch/ajop-direct-base-deployment-20261222.json','utf8')).launch;
  for (const [address,expected] of [[TOKEN,record.codeHashes.token],[USDC,null],[SALE,record.codeHashes.sale]]) {
    const code = await client.getBytecode({address});
    if (!code || (expected && keccak256(code).toLowerCase() !== expected.toLowerCase())) throw Error(`Dependency code mismatch ${address}`);
  }
  const [token,usdc,block,balance,gasPrice] = await Promise.all([
    client.readContract({address:SALE,abi:[{type:'function',name:'token',stateMutability:'view',inputs:[],outputs:[{type:'address'}]}],functionName:'token'}),
    client.readContract({address:SALE,abi:[{type:'function',name:'USDC',stateMutability:'view',inputs:[],outputs:[{type:'address'}]}],functionName:'USDC'}),
    client.getBlock(),client.getBalance({address:from}),client.getGasPrice()]);
  if (token.toLowerCase() !== TOKEN.toLowerCase() || usdc.toLowerCase() !== USDC.toLowerCase()) throw Error('Sale dependency mismatch');
  const artifact = compileAuction();
  const data = encodeDeployData({abi:artifact.abi,bytecode:`0x${artifact.evm.bytecode.object}`,args:[TOKEN,USDC,SALE]});
  const request = {account:from,data,value:0n};
  const results = await Promise.allSettled([client.estimateGas(request),estimateL1Fee(client,request),estimateOperatorFee(client,request),client.call(request)]);
  const value = i => results[i].status === 'fulfilled' ? results[i].value : null;
  const gas = value(0), l1 = value(1), operator = value(2), simulation = value(3);
  const total = gas !== null && l1 !== null && operator !== null ? gas*gasPrice+l1+operator : null;
  console.log(JSON.stringify({observedAt:new Date().toISOString(),chainId:8453,block:String(block.number),blockHash:block.hash,sender:from,
    balanceEth:formatEther(balance),compiler:solc.version(),creationBytes:(data.length-2)/2,
    creationDataHash:keccak256(data),sourceSha256:createHash('sha256').update(fs.readFileSync('agents/task-market/contracts/AjopTaskAuction.sol','utf8').replace(/\r\n/g,'\n')).digest('hex'),
    runtimeTemplateBytes:artifact.evm.deployedBytecode.object.length/2,gasPriceWei:String(gasPrice),
    gas:gas?.toString() ?? null,l1FeeWei:l1?.toString() ?? null,operatorFeeWei:operator?.toString() ?? null,
    estimatedTotalEth:total === null ? null : formatEther(total),runtimeHashFromSimulation:simulation?.data ? keccak256(simulation.data) : null,
    failures:results.map((r,i)=>r.status === 'rejected' ? ['gas','l1Fee','operatorFee','creationSimulation'][i] : null).filter(Boolean),
    broadcast:false,warning:'Estimate only. Fees change. No transaction was signed or sent.'},null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch(e) { console.error(e.shortMessage ?? e.message); process.exitCode=1; }
}
