import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createPublicClient, http, encodeDeployData, getAddress, isAddress, getContractAddress,
  keccak256, parseEther, toHex } from 'viem';
import { base } from 'viem/chains';
import { estimateL1Fee, estimateOperatorFee } from 'viem/op-stack';
import { compileAuction } from './estimate-auction-deployment.mjs';

const TOKEN = '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const SALE = '0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6';
const CREATION_HASH = '0x68b74363df9f3937eb5b8dd397eff1fa03885c337375cf2f4352d8404317bbd9';
const ceilMargin = n => (n * 120n + 99n) / 100n;

export function proposedBudget(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,5})(\.\d{1,18})?$/.test(value))
    throw Error('A positive ETH budget with at most 18 decimals is required');
  const n = parseEther(value);
  if (n <= 0n) throw Error('Budget must be positive');
  return n;
}
export function costCheck({gasEstimate,maxFeePerGas,l1Fee,operatorFee,budget,balance}) {
  if ([gasEstimate,maxFeePerGas,l1Fee,operatorFee,budget,balance].some(n => typeof n !== 'bigint' || n < 0n) ||
      gasEstimate === 0n || maxFeePerGas === 0n || budget === 0n) throw Error('Invalid fee data');
  const gas = ceilMargin(gasEstimate);
  const estimatedMaximum = gas * maxFeePerGas + ceilMargin(l1Fee) + ceilMargin(operatorFee);
  if (estimatedMaximum > budget) throw Error('Estimated cost exceeds proposed budget');
  if (balance < estimatedMaximum) throw Error('Insufficient sender ETH');
  return {gas,estimatedMaximum};
}

// Read-only RPC calls. This module never constructs a wallet client or sends a transaction.
export async function prepareDeployment({sender,budgetEth,client,artifact=compileAuction(),
  l1Estimator=estimateL1Fee,operatorEstimator=estimateOperatorFee}) {
  if (!isAddress(sender ?? '') || /^0x0{40}$/i.test(sender)) throw Error('Valid public sender required');
  const from = getAddress(sender), budget = proposedBudget(budgetEth);
  if (await client.getChainId() !== 8453) throw Error('Base mainnet required');
  const block = await client.getBlock({blockTag:'finalized'});
  if (block.number == null || !block.hash || block.number < 73655947n)
    throw Error('Finalized block unavailable or predates the dependencies');
  const record = JSON.parse(fs.readFileSync('docs/launch/ajop-direct-base-deployment-20261222.json','utf8')).launch;
  for (const [address,expected] of [[TOKEN,record.codeHashes.token],[USDC,null],[SALE,record.codeHashes.sale]]) {
    const code = await client.getBytecode({address,blockNumber:block.number});
    if (!code || code === '0x' || (expected && keccak256(code).toLowerCase() !== expected.toLowerCase()))
      throw Error('Dependency code mismatch');
  }
  const abi = [{type:'function',name:'token',stateMutability:'view',inputs:[],outputs:[{type:'address'}]},
    {type:'function',name:'USDC',stateMutability:'view',inputs:[],outputs:[{type:'address'}]}];
  for (const [functionName,expected] of [['token',TOKEN],['USDC',USDC]]) {
    const actual = await client.readContract({address:SALE,abi,functionName,blockNumber:block.number});
    if (actual.toLowerCase() !== expected.toLowerCase()) throw Error('Sale dependency mismatch');
  }
  const data = encodeDeployData({abi:artifact.abi,bytecode:`0x${artifact.evm.bytecode.object}`,args:[TOKEN,USDC,SALE]});
  if (keccak256(data) !== CREATION_HASH) throw Error('Creation data differs from reviewed build');
  const [nonce,latestNonce,balance,fees] = await Promise.all([
    client.getTransactionCount({address:from,blockTag:'pending'}),
    client.getTransactionCount({address:from,blockTag:'latest'}),
    client.getBalance({address:from}),client.estimateFeesPerGas()]);
  if (nonce !== latestNonce) throw Error('Pending sender transactions; resolve nonce first');
  const predicted = getContractAddress({from,nonce:BigInt(nonce)});
  const existing = await client.getBytecode({address:predicted});
  if (existing && existing !== '0x') throw Error('Predicted address already has code');
  const request = {account:from,data,value:0n};
  const [gasEstimate,l1Fee,operatorFee,simulation] = await Promise.all([
    client.estimateGas(request),l1Estimator(client,request),operatorEstimator(client,request),client.call(request)]);
  if (!simulation.data || simulation.data === '0x') throw Error('Creation simulation returned no runtime');
  const {gas,estimatedMaximum} = costCheck({gasEstimate,maxFeePerGas:fees.maxFeePerGas,l1Fee,operatorFee,budget,balance});
  if (fees.maxPriorityFeePerGas == null || fees.maxPriorityFeePerGas > fees.maxFeePerGas)
    throw Error('Invalid priority fee');
  return {observedAt:new Date().toISOString(),chainId:8453,finalizedBlock:String(block.number),blockHash:block.hash,
    sender:from,predictedAddress:predicted,nonce,creationDataHash:CREATION_HASH,
    runtimeHashFromSimulation:keccak256(simulation.data),balanceWei:String(balance),
    proposedBudgetWei:String(budget),estimatedMaximumWei:String(estimatedMaximum),
    feeEstimate:{gas:String(gas),gasEstimate:String(gasEstimate),l1FeeWei:String(l1Fee),operatorFeeWei:String(operatorFee)},
    transaction:{type:'0x2',chainId:'0x2105',from,nonce:toHex(nonce),data,value:'0x0',gas:toHex(gas),
      maxFeePerGas:toHex(fees.maxFeePerGas),maxPriorityFeePerGas:toHex(fees.maxPriorityFeePerGas)},
    signed:false,broadcast:false,operatorApprovalRequired:true,
    warning:'Budget is a proposal. L1 and operator fees can change and are not hard-capped by the transaction. Recheck fees, nonce, source and review before signing.'};
}
async function main() {
  const args = process.argv.slice(2), opts = {};
  for (let i=0;i<args.length;i+=2) {
    if (!['--sender','--budget-eth','--rpc'].includes(args[i]) || !args[i+1] || Object.hasOwn(opts,args[i]))
      throw Error('Usage: --sender ADDRESS --budget-eth ETH [--rpc HTTPS_URL]');
    opts[args[i]]=args[i+1];
  }
  const rpc = new URL(opts['--rpc'] ?? process.env.AJOP_BASE_RPC ?? 'https://mainnet.base.org');
  if (rpc.protocol !== 'https:' || rpc.username || rpc.password) throw Error('Trusted HTTPS RPC required');
  const client = createPublicClient({chain:base,transport:http(rpc.href,{timeout:20000,retryCount:1})});
  console.log(JSON.stringify(await prepareDeployment({sender:opts['--sender'],budgetEth:opts['--budget-eth'],client}),null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch(e) {
    console.error(/https?:|Request|authorization|api.?key/i.test(e.message) ? 'RPC or simulation unavailable' : e.shortMessage ?? e.message);
    process.exitCode=1;
  }
}
