import { encodeFunctionData, getAddress, isAddress, padHex, zeroHash } from 'viem';
import { quoteCctpUsdcFees } from '../../sdk/cctp-fee-quote.js';

// Circle mainnet native USDC and TokenMessengerV2. See the source links in
// docs/operations/task-market-cctp.md. No signer or transaction transport.
export const routes = Object.freeze({
  ethereum: { chainId: 1, domain: 0, usdc: getAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') },
  arbitrum: { chainId: 42161, domain: 3, usdc: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831' },
  polygon: { chainId: 137, domain: 7, usdc: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359' },
});
export const messenger = '0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d';
const approveAbi = [{ type:'function', name:'approve', stateMutability:'nonpayable',
  inputs:[{name:'spender',type:'address'},{name:'amount',type:'uint256'}], outputs:[{type:'bool'}] }];
const burnAbi = [{ type:'function', name:'depositForBurn', stateMutability:'nonpayable',
  inputs:[{name:'amount',type:'uint256'},{name:'destinationDomain',type:'uint32'},
    {name:'mintRecipient',type:'bytes32'},{name:'burnToken',type:'address'},
    {name:'destinationCaller',type:'bytes32'},{name:'maxFee',type:'uint256'},
    {name:'minFinalityThreshold',type:'uint32'}], outputs:[{type:'uint64'}] }];
const readAbi = [
  {type:'function',name:'decimals',stateMutability:'view',inputs:[],outputs:[{type:'uint8'}]},
  {type:'function',name:'balanceOf',stateMutability:'view',inputs:[{type:'address'}],outputs:[{type:'uint256'}]},
  {type:'function',name:'allowance',stateMutability:'view',inputs:[{type:'address'},{type:'address'}],outputs:[{type:'uint256'}]},
  {type:'function',name:'remoteTokenMessengers',stateMutability:'view',inputs:[{type:'uint32'}],outputs:[{type:'bytes32'}]},
];

export function usdcAtomic(value, allowZero = false) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value))
    throw Error('Invalid USDC amount');
  const [whole, fraction = ''] = value.split('.');
  const n = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
  if (!allowZero && n === 0n) throw Error('Amount must be positive');
  return n;
}
function address(value) {
  if (typeof value !== 'string' || !isAddress(value) || /^0x0{40}$/i.test(value))
    throw Error('A valid nonzero EVM address is required');
  return getAddress(value);
}

// The injected public client must be read-only. All observations are pinned to
// one finalized source block. Returned transactions are unsigned and never sent.
export async function prepareCctpUnsigned({ source, sender, recipient, amountUsdc, maxFeeUsdc,
  client, quoteFees = quoteCctpUsdcFees }) {
  if (!Object.hasOwn(routes, source)) throw Error('Unsupported source network');
  const route = routes[source], from = address(sender), to = address(recipient);
  const amount = usdcAtomic(amountUsdc), maxFee = usdcAtomic(maxFeeUsdc, true);
  if (maxFee >= amount) throw Error('Maximum fee must be less than amount');
  if (await client.getChainId() !== route.chainId) throw Error('RPC chain mismatch');
  const block = await client.getBlock({blockTag:'finalized'});
  if (block.number == null || !block.hash) throw Error('Finalized block unavailable');
  const blockNumber = block.number;
  const [tokenCode, messengerCode] = await Promise.all([
    client.getBytecode({address:route.usdc,blockNumber}),
    client.getBytecode({address:messenger,blockNumber}),
  ]);
  if (!tokenCode || tokenCode === '0x' || !messengerCode || messengerCode === '0x')
    throw Error('Missing source contract code');
  const read = (contract, functionName, args = []) =>
    client.readContract({address:contract,abi:readAbi,functionName,args,blockNumber});
  const [decimals, balance, allowance, remote] = await Promise.all([
    read(route.usdc,'decimals'), read(route.usdc,'balanceOf',[from]),
    read(route.usdc,'allowance',[from,messenger]), read(messenger,'remoteTokenMessengers',[6]),
  ]);
  if (Number(decimals) !== 6) throw Error('Unexpected USDC decimals');
  if (balance < amount) throw Error('Insufficient native USDC balance');
  if (typeof remote !== 'string' || remote.toLowerCase() !== padHex(messenger,{size:32}).toLowerCase())
    throw Error('Unexpected Base remote messenger');
  const quote = await quoteFees({source,destination:'base',amountUsdc,environment:'mainnet'});
  const standard = quote.quotes.find(q => q.finalityThreshold === 2000);
  if (!standard || BigInt(standard.estimatedFeeAtomic) > maxFee) throw Error('Fee cap below standard quote');
  const tx = (target, data, purpose) => ({chainId:route.chainId,from,to:target,data,value:'0x0',purpose});
  const approve = n => tx(route.usdc,encodeFunctionData({abi:approveAbi,functionName:'approve',args:[messenger,n]}),
    n === 0n ? 'reset allowance' : 'approve exact USDC amount');
  const transactions = [];
  if (allowance < amount) {
    if (allowance > 0n) transactions.push(approve(0n));
    transactions.push(approve(amount));
  }
  transactions.push(tx(messenger,encodeFunctionData({abi:burnAbi,functionName:'depositForBurn',
    args:[amount,6,padHex(to,{size:32}),route.usdc,zeroHash,maxFee,2000]}),'burn USDC for Base'));
  return {source,sourceChainId:route.chainId,destination:'base',destinationDomain:6,sender:from,
    recipient:to,amountAtomic:String(amount),maxFeeAtomic:String(maxFee),
    observedAllowanceAtomic:String(allowance),observedBalanceAtomic:String(balance),
    block:String(blockNumber),blockHash:block.hash,quote,transactions,
    signed:false,broadcast:false,credited:false,
    warning:'Review every transaction in your wallet. Source USDC is burned; destination mint requires a Circle attestation and a separate Base receiveMessage transaction. Gas is extra. No AJOP purchase or task is created.'};
}
