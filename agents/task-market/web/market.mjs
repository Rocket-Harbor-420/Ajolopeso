import { parseAbi, isAddress, parseUnits, keccak256, encodeFunctionData } from 'viem';

export const auctionAbi = parseAbi([
  'function ajop() view returns (address)', 'function usdc() view returns (address)', 'function sale() view returns (address)',
  'function intakePaused() view returns (bool)', 'function taskCount() view returns (uint256)',
  'function tasks(uint256) view returns (address sponsor,address resolver,address agent,uint256 budget,uint256 award,uint256 bidDeadline,uint256 workDuration,uint256 nextDeadline,bytes32 termsHash,bytes32 deliveryHash,uint8 state)',
  'function credits(address) view returns (uint256)',
  'function open(uint256,address,bytes32,uint256,uint256) returns (uint256)',
  'function openWithUsdc(uint256,uint256,uint256,address,bytes32,uint256,uint256) returns (uint256)',
  'function bid(uint256,uint256)', 'function assign(uint256,address)', 'function submit(uint256,bytes32)',
  'function accept(uint256)', 'function dispute(uint256)', 'function resolve(uint256,uint256)',
  'function expire(uint256)', 'function withdraw()',
]);
export const tokenAbi = parseAbi(['function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)']);
export const saleAbi = parseAbi(['function quote(uint256) view returns (uint256)']);
export const states = ['None','Open','Assigned','Submitted','Disputed','Closed'];
export const validAddress = s => typeof s === 'string' && isAddress(s) && !/^0x0{40}$/i.test(s);
export function validConfig(c) {
  return c?.enabled === true && c.chainId === 8453 && validAddress(c.auction) && validAddress(c.ajop) &&
    validAddress(c.usdc) && validAddress(c.sale) && /^0x[\da-f]{64}$/i.test(c.runtimeCodeHash ?? '') &&
    !/^0x0{64}$/i.test(c.runtimeCodeHash) && typeof c.rpcUrl === 'string' && /^https:\/\//.test(c.rpcUrl);
}
export function amountUnits(s, decimals=18) {
  if (typeof s !== 'string' || !new RegExp(`^(0|[1-9]\\d{0,17})(\\.\\d{1,${decimals}})?$`).test(s)) throw Error('Importe inválido / Invalid amount');
  const n = parseUnits(s,decimals);
  if (n <= 0n) throw Error('El importe debe ser positivo / Amount must be positive');
  return n;
}
export function taskId(s) {
  if (!/^[1-9]\d{0,17}$/.test(String(s))) throw Error('ID inválido / Invalid ID');
  return BigInt(s);
}
export function hash32(s) {
  if (!/^0x[\da-f]{64}$/i.test(s ?? '') || /^0x0{64}$/i.test(s)) throw Error('Hash inválido / Invalid hash');
  return s;
}
export function opening({asset,amount,resolver,termsHash,deadline,workHours,now,quote}) {
  if (!['ajop','usdc'].includes(asset) || !validAddress(resolver)) throw Error('Datos inválidos / Invalid details');
  const value = amountUnits(amount,asset === 'usdc' ? 6 : 18);
  const end = BigInt(deadline), duration = BigInt(workHours)*3600n, timestamp = BigInt(now);
  if (end < timestamp+3600n || end > timestamp+30n*86400n || duration < 3600n || duration > 30n*86400n ||
      (asset === 'usdc' && (value%4n !== 0n || !quote || quote <= 0n))) throw Error('Plazo o cotización inválidos / Invalid deadline or quote');
  hash32(termsHash);
  return {value, functionName:asset === 'usdc' ? 'openWithUsdc' : 'open',
    args:asset === 'usdc' ? [value,quote,timestamp+600n,resolver,termsHash,end,duration] : [value,resolver,termsHash,end,duration]};
}
export function action(name, data={}) {
  const id = () => taskId(data.id);
  switch (name) {
    case 'bid': return {functionName:name,args:[id(),amountUnits(data.amount)]};
    case 'assign': if (!validAddress(data.address)) throw Error('Dirección inválida / Invalid address'); return {functionName:name,args:[id(),data.address]};
    case 'submit': return {functionName:name,args:[id(),hash32(data.hash)]};
    case 'resolve': return {functionName:name,args:[id(),data.amount === '0' ? 0n : amountUnits(data.amount)]};
    case 'accept': case 'dispute': case 'expire': return {functionName:name,args:[id()]};
    case 'withdraw': return {functionName:name,args:[]};
    default: throw Error('Acción inválida / Invalid action');
  }
}
export const calldata = call => encodeFunctionData({abi:auctionAbi,...call});
export const fileHash = bytes => keccak256(new Uint8Array(bytes));
