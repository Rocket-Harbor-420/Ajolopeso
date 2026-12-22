import { readFile, writeFile } from 'node:fs/promises';
import { createPublicClient, http, keccak256, parseAbi } from 'viem';

// Read-only evidence. The primary supplies the finalized block. The peer must
// agree on its hash and state, even if its own finalized head is behind.
const configPath = process.argv[2] ?? 'deploy/ajop-node/config.json';
const outputPath = process.argv[3];
const config = JSON.parse(await readFile(configPath, 'utf8'));
const urls = ['https://base.gateway.tenderly.co', 'https://base-rpc.publicnode.com'];
const clients = urls.map(url => createPublicClient({ transport: http(url, { timeout: 15000, retryCount: 1 }) }));
const heads = await Promise.all(clients.map(async (client, i) => {
  const chainId = await client.getChainId();
  if (chainId !== 8453) throw Error('Unexpected chain');
  const block = await client.getBlock({ blockTag: 'finalized' });
  return { rpc: urls[i], number: block.number.toString(), hash: block.hash };
}));
const height = BigInt(heads[0].number);
if (height < BigInt(config.startBlock)) throw Error('Primary finalized head precedes launch');
const addresses = { ...config.addresses, usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' };
const abi = parseAbi([
  'function totalSupply() view returns (uint256)', 'function MAX_SUPPLY() view returns (uint256)',
  'function decimals() view returns (uint8)', 'function sale() view returns (address)',
  'function paused() view returns (bool)', 'function totalUsdcReceived() view returns (uint256)',
  'function ajopPerUsdc() view returns (uint256)', 'function owner() view returns (address)',
  'function locked() view returns (uint256)', 'function balanceOf(address) view returns (uint256)',
  'function released() view returns (bool)', 'function operator() view returns (address)'
]);
const checks = [
  ['token', 'totalSupply'], ['token', 'MAX_SUPPLY'], ['token', 'decimals'], ['token', 'sale'],
  ['sale', 'paused'], ['sale', 'totalUsdcReceived'], ['sale', 'ajopPerUsdc'], ['sale', 'owner'],
  ['proceeds', 'locked'], ['usdc', 'balanceOf', addresses.proceeds],
  ['usdc', 'balanceOf', addresses.budget], ['token', 'balanceOf', addresses.teamVault],
  ['token', 'balanceOf', config.roles.operatorRecipient], ['teamVault', 'released'], ['coordinator', 'operator']
];
const states = [];
for (const client of clients) {
  const block = await client.getBlock({ blockNumber: height });
  const codeHashes = {};
  for (const key of Object.keys(config.codeHashes)) {
    const code = await client.getBytecode({ address: addresses[key], blockNumber: height });
    if (!code || keccak256(code) !== config.codeHashes[key]) throw Error('Code mismatch: ' + key);
    codeHashes[key] = keccak256(code);
  }
  const values = {};
  for (const [key, functionName, arg] of checks) {
    const value = await client.readContract({ address: addresses[key], abi, functionName,
      args: arg ? [arg] : [], blockNumber: height });
    values[key + '.' + functionName + (arg ? '(' + arg + ')' : '')] = typeof value === 'bigint' ? value.toString() : value;
  }
  states.push({ block: block.number.toString(), hash: block.hash,
    timestamp: new Date(Number(block.timestamp) * 1000).toISOString(), codeHashes, values });
}
if (JSON.stringify(states[0]) !== JSON.stringify(states[1])) throw Error('RPC state disagreement');

const marketUrl = 'https://api.dexscreener.com/token-pairs/v1/base/' + addresses.token;
let market;
try {
  const response = await fetch(marketUrl, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const pairs = await response.json();
  if (!Array.isArray(pairs)) throw Error('Unexpected response');
  market = { source: marketUrl, observedAt: new Date().toISOString(),
    scope: 'DEX Screener indexed Base pools only; not proof of all markets',
    pairs: pairs.filter(p => [p.baseToken?.address, p.quoteToken?.address].some(a => a?.toLowerCase() === addresses.token.toLowerCase()))
      .map(p => ({ dexId: p.dexId, pairAddress: p.pairAddress, url: p.url,
        priceUsd: p.priceUsd ?? null, liquidityUsd: p.liquidity?.usd ?? null,
        volume24h: p.volume?.h24 ?? null, reportedMarketCap: p.marketCap ?? null, fdv: p.fdv ?? null })) };
} catch (error) { market = { source: marketUrl, error: error.message }; }

const evidence = { format: 'ajop-market-evidence-v1', observedAt: new Date().toISOString(),
  chainId: 8453, finalizedBy: urls[0], peerFinalityMayLag: true, heads, addresses,
  state: states[0], peerStateMatches: true, market,
  limitations: ['USDC received is a contract counter, not an attribution of external revenue.',
    'Total supply includes the team vault. Circulating supply requires a separate methodology.',
    'No transaction was signed or broadcast.'] };
const json = JSON.stringify(evidence, null, 2) + '\n';
if (outputPath) await writeFile(outputPath, json, 'utf8');
else process.stdout.write(json);
