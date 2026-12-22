import { readFile } from 'node:fs/promises';
import { TOKEN, USDC, SALE, RUNTIME_HASH } from './auction-deployment-constants.mjs';
import { pathToFileURL } from 'node:url';
import { createPublicClient, http, parseAbi, parseUnits, encodeFunctionData, keccak256, isAddress, getAddress } from 'viem';

const auctionAbi = parseAbi([
  'function ajop() view returns (address)', 'function usdc() view returns (address)', 'function sale() view returns (address)',
  'function intakePaused() view returns (bool)',
  'function open(uint256 budget,address resolver,bytes32 termsHash,uint256 bidDeadline,uint256 workDuration) returns (uint256)',
  'function openWithUsdc(uint256 amount,uint256 minAjop,uint256 purchaseDeadline,address resolver,bytes32 termsHash,uint256 bidDeadline,uint256 workDuration) returns (uint256)',
]);
const saleAbi = parseAbi(['function quote(uint256 amount) view returns (uint256)']);
const erc20Abi = parseAbi(['function approve(address spender,uint256 amount) returns (bool)']);
const same = (a,b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

// Check the reviewed runtime before preparing an approval to spend tokens.
export async function verifyAuctionForOpening(client, address, runtimeHash = RUNTIME_HASH) {
  if (!isAddress(address ?? '') || /^0x0{40}$/i.test(address) || await client.getChainId() !== 8453)
    throw Error('Valid auction address and Base mainnet required');
  const finalized = await client.getBlock({blockTag:'finalized'});
  if (finalized.number == null || finalized.number < 73655947n || !finalized.hash)
    throw Error('Finalized block unavailable or predates dependencies');
  const code = await client.getBytecode({address,blockNumber:finalized.number});
  if (!code || code === '0x' || !same(keccak256(code),runtimeHash)) throw Error('Unverified auction bytecode');
  const read = functionName => client.readContract({address,abi:auctionAbi,functionName});
  const [token,usdc,sale,paused,block] = await Promise.all([
    read('ajop'),read('usdc'),read('sale'),read('intakePaused'),client.getBlock()
  ]);
  if (!same(token,TOKEN) || !same(usdc,USDC) || !same(sale,SALE)) throw Error('Unexpected auction dependencies');
  if (paused !== false) throw Error('New task intake is paused');
  return block;
}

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
  const rpc = new URL(opts.rpc);
  if (rpc.protocol !== 'https:' || rpc.username || rpc.password) throw Error('HTTPS RPC required');
  const client = createPublicClient({transport:http(rpc.href,{timeout:15000})});
  const block = await verifyAuctionForOpening(client,opts.auction);
  const amount = parseUnits(amountText,asset === 'usdc' ? 6 : 18);
  const quote = asset === 'usdc' ? await client.readContract({address:SALE,abi:saleAbi,functionName:'quote',args:[amount]}) : undefined;
  const transactions = buildTransactions({auction:opts.auction,resolver:opts.resolver,termsHash:keccak256(terms),
    bidDeadline:BigInt(deadline/1000),workDuration:BigInt(opts['work-hours'])*3600n,amount,asset,quote,now:block.timestamp});
  console.log(JSON.stringify({network:'Base',asset,amountAtomic:String(amount),ajopQuoteAtomic:quote?.toString(),
    termsHash:keccak256(terms),warning:'Unsigned. Verify auction bytecode and resolver independently. USDC purchase is irreversible; refunds are AJOP. Approve then open before the quote deadline.',transactions},null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (e) {
    console.error(/https?:|request|authorization|api.?key/i.test(e.message) ? 'RPC unavailable' : e.shortMessage ?? e.message);
    process.exitCode=1;
  }
}
