import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createPublicClient, http, parseAbi, parseUnits, encodeFunctionData, keccak256, isAddress, getAddress } from 'viem';

const TOKEN = '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const SALE = '0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6';
const auctionAbi = parseAbi([
  'function ajop() view returns (address)', 'function usdc() view returns (address)', 'function sale() view returns (address)',
  'function open(uint256 budget,address resolver,bytes32 termsHash,uint256 bidDeadline,uint256 workDuration) returns (uint256)',
  'function openWithUsdc(uint256 amount,uint256 minAjop,uint256 purchaseDeadline,address resolver,bytes32 termsHash,uint256 bidDeadline,uint256 workDuration) returns (uint256)',
]);
const saleAbi = parseAbi(['function quote(uint256 amount) view returns (uint256)']);
const erc20Abi = parseAbi(['function approve(address spender,uint256 amount) returns (bool)']);
const same = (a,b) => a.toLowerCase() === b.toLowerCase();

export function buildTransactions({auction,resolver,termsHash,bidDeadline,workDuration,amount,asset,quote,now}) {
  if (!isAddress(auction) || !isAddress(resolver) || /^0x0{40}$/i.test(resolver) ||
      !/^0x[0-9a-f]{64}$/i.test(termsHash) || /^0x0{64}$/i.test(termsHash) || amount <= 0n ||
      bidDeadline < now + 3600n || bidDeadline > now + 30n*86400n || workDuration < 3600n || workDuration > 30n*86400n ||
      !['ajop','usdc'].includes(asset) || (asset === 'usdc' && (amount % 4n !== 0n || !quote || quote <= 0n))) throw Error('Invalid auction parameters');
  const tx = (to,abi,functionName,args) => ({chainId:'0x2105',to:getAddress(to),value:'0x0',data:encodeFunctionData({abi,functionName,args})});
  const approval = tx(asset === 'usdc' ? USDC : TOKEN,erc20Abi,'approve',[auction,amount]);
  const open = asset === 'usdc'
    ? tx(auction,auctionAbi,'openWithUsdc',[amount,quote,now+600n,resolver,termsHash,bidDeadline,workDuration])
    : tx(auction,auctionAbi,'open',[amount,resolver,termsHash,bidDeadline,workDuration]);
  return [approval,open];
}

async function main() {
  const argv = process.argv.slice(2), opts = {};
  for (let i=0;i<argv.length;i+=2) {
    if (!/^--(rpc|auction|resolver|terms|deadline|work-hours|ajop|usdc)$/.test(argv[i]) || !argv[i+1] || opts[argv[i].slice(2)]) throw Error('Invalid arguments');
    opts[argv[i].slice(2)] = argv[i+1];
  }
  const asset = opts.usdc ? 'usdc' : 'ajop';
  if (!opts.rpc || !isAddress(opts.auction ?? '') || !isAddress(opts.resolver ?? '') || !opts.terms || !opts.deadline ||
      !/^\d+$/.test(opts['work-hours'] ?? '') || Boolean(opts.usdc) === Boolean(opts.ajop)) throw Error('Required: --rpc URL --auction ADDRESS --resolver ADDRESS --terms FILE --deadline ISO_UTC --work-hours N and --usdc N or --ajop N');
  const amountText = opts[asset];
  if (!(asset === 'usdc' ? /^\d+(\.\d{1,6})?$/ : /^\d+(\.\d{1,18})?$/).test(amountText)) throw Error('Invalid amount');
  const deadline = Date.parse(opts.deadline);
  if (!Number.isFinite(deadline) || new Date(deadline).toISOString().replace('.000Z','Z') !== opts.deadline || deadline % 1000) throw Error('Use ISO UTC seconds');
  const terms = await readFile(opts.terms);
  if (!terms.length) throw Error('Terms file is empty');
  const client = createPublicClient({transport:http(opts.rpc,{timeout:15000})});
  if (await client.getChainId() !== 8453) throw Error('Base mainnet required');
  const read = functionName => client.readContract({address:opts.auction,abi:auctionAbi,functionName});
  const [token,usdc,sale,block] = await Promise.all([read('ajop'),read('usdc'),read('sale'),client.getBlock()]);
  if (!same(token,TOKEN) || !same(usdc,USDC) || !same(sale,SALE)) throw Error('Unexpected auction dependencies');
  const amount = parseUnits(amountText,asset === 'usdc' ? 6 : 18);
  const quote = asset === 'usdc' ? await client.readContract({address:SALE,abi:saleAbi,functionName:'quote',args:[amount]}) : undefined;
  const transactions = buildTransactions({auction:opts.auction,resolver:opts.resolver,termsHash:keccak256(terms),
    bidDeadline:BigInt(deadline/1000),workDuration:BigInt(opts['work-hours'])*3600n,amount,asset,quote,now:block.timestamp});
  console.log(JSON.stringify({network:'Base',asset,amountAtomic:String(amount),ajopQuoteAtomic:quote?.toString(),
    termsHash:keccak256(terms),warning:'Unsigned. Verify auction bytecode and resolver independently. USDC purchase is irreversible; refunds are AJOP. Approve then open before the quote deadline.',transactions},null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (e) { console.error(e.shortMessage ?? e.message); process.exitCode=1; }
}
