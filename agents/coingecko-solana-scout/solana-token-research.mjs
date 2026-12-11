#!/usr/bin/env node
// Harbor Solana Token Research Agent
// Fixed, read-only CoinGecko/GeckoTerminal data fetcher. No model, wallet,
// transaction, account, credential, plugin, or dynamic-code execution.
import { createHash } from 'node:crypto';

const VERSION = '1.0.1';
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;
const REQUEST_SPACING_MS = 3_000;
const GECKO_BASE = 'https://api.geckoterminal.com/api/v2';
const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';
const SOLANA_NETWORK = 'solana';
const DISCLAIMER = 'Research screen only. Not a security audit, price forecast, investment recommendation, or executable arbitrage quote. It does not account for fees, slippage, route depth, latency, inventory, transfer restrictions, or market impact, and it never connects to a wallet or sends a transaction.';

function fail(message) { const error = new Error(message); error.name = 'InputError'; throw error; }
function safeText(value, max = 120) { return String(value ?? '').replace(/[\r\n\t<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function finitePositive(value) { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : null; }
function formatUsd(value) { if (!Number.isFinite(value)) return 'unknown'; return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 8 }).format(value); }
function hash(bytes) { return createHash('sha256').update(bytes).digest('hex'); }

let lastRequestAt = 0;
const sourceRecords = [];

async function readJson(rawUrl, { optional = false } = {}) {
  let url;
  try { url = new URL(rawUrl); } catch { throw new Error('Internal URL construction failed.'); }
  const allowed = url.protocol === 'https:' && (
    (url.hostname === 'api.geckoterminal.com' && url.pathname.startsWith('/api/v2/')) ||
    (url.hostname === 'api.coingecko.com' && url.pathname.startsWith('/api/v3/simple/price'))
  );
  if (!allowed || url.username || url.password || url.port || url.hash) throw new Error('Request blocked: URL is outside the fixed HTTPS source allowlist.');
  const waitMs = REQUEST_SPACING_MS - (Date.now() - lastRequestAt);
  if (waitMs > 0) await new Promise(resolve => setTimeout(resolve, waitMs));
  const fetchedAt = new Date().toISOString();
  const response = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), headers: { accept: 'application/json;version=20230203' } });
  lastRequestAt = Date.now();
  if ([301, 302, 303, 307, 308].includes(response.status)) throw new Error('Redirect blocked by policy.');
  const declaredLength = Number(response.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) throw new Error(`Response rejected: Content-Length exceeds ${MAX_RESPONSE_BYTES} bytes.`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Response did not contain a readable body.');
  const chunks = []; let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) { await reader.cancel(); throw new Error(`Response rejected after exceeding ${MAX_RESPONSE_BYTES} bytes.`); }
    chunks.push(value);
  }
  const body = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)));
  const record = { url: `${url.origin}${url.pathname}${url.search}`, method: 'GET', status: response.status, fetched_at: fetchedAt, response_bytes: body.length, response_sha256: hash(body) };
  sourceRecords.push(record);
  if (optional && !response.ok) return { value: null, record, error: `HTTP ${response.status}` };
  if (!response.ok) throw new Error(`Public data source returned HTTP ${response.status} for ${url.hostname}.`);
  let value;
  try { value = JSON.parse(body.toString('utf8')); } catch { throw new Error(`Public data source returned invalid JSON from ${url.hostname}.`); }
  return { value, record };
}

function outputMarkdown(report) {
  const t = report.token; const p = report.price_comparison;
  const lines = [
    `# Solana token research: ${safeText(t.symbol || t.name || report.mint, 64)}`, '',
    `- **Mint:** \`${report.mint}\``, `- **Observed:** ${report.observed_at} (UTC)`,
    `- **Agent:** Harbor Solana Token Research Agent ${VERSION}`,
    `- **GeckoTerminal token price:** ${formatUsd(p.geckoterminal_usd)}`,
    `- **CoinGecko global price:** ${formatUsd(p.coingecko_global_usd)}`,
    `- **Global-to-on-chain price gap:** ${p.gap_percent === null ? 'unknown' : `${p.gap_percent.toFixed(4)}%`}`,
    '', '## Liquidity snapshot', '',
    `Identity-matched pools: ${report.liquidity.returned_pool_count}; excluded unmatched pools: ${report.liquidity.excluded_unmatched_pool_count}; API-reported reserves for the first returned page: ${formatUsd(report.liquidity.returned_pool_liquidity_usd)}; largest returned pool share: ${report.liquidity.largest_pool_share_percent === null ? 'unknown' : `${report.liquidity.largest_pool_share_percent.toFixed(2)}%`}.`,
    '', '| Pool | Reserves (API-reported) | 24h volume | Mint-side price | 24h price change |', '|---|---:|---:|---:|---:|',
    ...report.pools.slice(0, 5).map(pool => `| ${safeText(pool.name, 90) || 'Unnamed pool'} (${pool.token_side} side) | ${formatUsd(pool.liquidity_usd)} (API-reported) | ${formatUsd(pool.volume_24h_usd)} | ${formatUsd(pool.mint_price_usd)} | ${pool.price_change_24h_percent === null ? 'unknown' : `${pool.price_change_24h_percent.toFixed(3)}%`} |`),
    '', '## Screening signals', '', ...report.screening_signals.map(signal => `- ${signal}`),
    '', '## Data sources', '',
    ...report.sources.map(source => `- [${safeText(new URL(source.url).hostname)}](${source.url}) — HTTP ${source.status}, ${source.response_bytes} bytes, SHA-256 \`${source.response_sha256}\`, fetched ${source.fetched_at}.`),
    '', `> ${DISCLAIMER}`, '', 'CoinGecko and GeckoTerminal data attribution: https://www.coingecko.com/en/api. Public GeckoTerminal API responses may change and are subject to rate limits.', ''
  ];
  return lines.join('\n');
}

async function research(mint) {
  if (!MINT_RE.test(mint)) fail('Provide one base58 Solana mint address (32–44 characters).');
  const tokenUrl = `${GECKO_BASE}/networks/${SOLANA_NETWORK}/tokens/${encodeURIComponent(mint)}`;
  const poolsUrl = `${GECKO_BASE}/networks/${SOLANA_NETWORK}/tokens/${encodeURIComponent(mint)}/pools?page=1`;
  const gtPriceUrl = `${GECKO_BASE}/simple/networks/${SOLANA_NETWORK}/token_price/${encodeURIComponent(mint)}`;
  const tokenReply = await readJson(tokenUrl); const token = tokenReply.value?.data?.attributes;
  if (!token || token.address !== mint) throw new Error('Token response did not match the requested Solana mint.');
  const poolsReply = await readJson(poolsUrl); const poolsRaw = poolsReply.value?.data;
  if (!Array.isArray(poolsRaw)) throw new Error('Pool response did not contain the expected pool list.');
  const gtPriceReply = await readJson(gtPriceUrl); const gtPrice = gtPriceReply.value?.data?.attributes?.token_prices?.[mint];
  const gtPriceUsd = finitePositive(gtPrice);
  let coingeckoPriceUsd = null;
  const coinId = typeof token.coingecko_coin_id === 'string' && /^[a-z0-9-]{1,80}$/.test(token.coingecko_coin_id) ? token.coingecko_coin_id : null;
  if (coinId) {
    const cgUrl = `${COINGECKO_BASE}/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd`;
    const cgReply = await readJson(cgUrl, { optional: true }); coingeckoPriceUsd = finitePositive(cgReply.value?.[coinId]?.usd);
  }
  const expectedTokenId = `${SOLANA_NETWORK}_${mint}`;
  const identityCheckedPools = poolsRaw.map(item => {
    const a = item?.attributes ?? {}; const changes = a.price_change_percentage ?? {}; const volume = a.volume_usd ?? {};
    const baseId = item?.relationships?.base_token?.data?.id ?? null;
    const quoteId = item?.relationships?.quote_token?.data?.id ?? null;
    const tokenSide = baseId === expectedTokenId ? 'base' : quoteId === expectedTokenId ? 'quote' : null;
    const mintPriceUsd = tokenSide === 'base' ? finitePositive(a.base_token_price_usd) : tokenSide === 'quote' ? finitePositive(a.quote_token_price_usd) : null;
    return { address: safeText(a.address, 80), name: safeText(a.name, 120), base_token_id: baseId, quote_token_id: quoteId, token_side: tokenSide, pool_created_at: a.pool_created_at ?? null, liquidity_usd: finitePositive(a.reserve_in_usd), volume_24h_usd: finitePositive(volume.h24), mint_price_usd: mintPriceUsd, price_change_24h_percent: Number.isFinite(Number(changes.h24)) ? Number(changes.h24) : null, transactions_24h_buys: Number.isFinite(Number(a.transactions?.h24?.buys)) ? Number(a.transactions.h24.buys) : null, transactions_24h_sells: Number.isFinite(Number(a.transactions?.h24?.sells)) ? Number(a.transactions.h24.sells) : null };
  });
  const rejectedPoolCount = identityCheckedPools.filter(pool => pool.token_side === null).length;
  const pools = identityCheckedPools.filter(pool => pool.token_side !== null).sort((a, b) => (b.liquidity_usd ?? 0) - (a.liquidity_usd ?? 0));
  const returnedPoolLiquidity = pools.reduce((sum, pool) => sum + (pool.liquidity_usd ?? 0), 0);
  const largestPoolLiquidity = pools[0]?.liquidity_usd ?? null;
  const largestPoolShare = returnedPoolLiquidity > 0 && largestPoolLiquidity !== null ? largestPoolLiquidity / returnedPoolLiquidity * 100 : null;
  const gapPercent = coingeckoPriceUsd && gtPriceUsd ? (gtPriceUsd / coingeckoPriceUsd - 1) * 100 : null;
  const signals = [];
  if (rejectedPoolCount > 0) signals.push(`${rejectedPoolCount} returned pool(s) lacked a base/quote relationship matching the requested mint and were excluded.`);
  if (pools.length === 0) signals.push('No pools were returned for this mint; market coverage is unknown.');
  if (returnedPoolLiquidity > 0 && returnedPoolLiquidity < 25_000) signals.push('Returned-pool liquidity is below the agent’s internal USD 25,000 screening threshold.');
  if (largestPoolShare !== null && largestPoolShare >= 30) signals.push('One pool is at least 30% of returned-page liquidity; review concentration and data coverage (internal heuristic, not a safety threshold).');
  if (gapPercent !== null && Math.abs(gapPercent) > 2) signals.push('CoinGecko and GeckoTerminal spot references differ by more than 2%; investigate data timing, venue mix, and pool depth.');
  if (signals.length === 0) signals.push('No configured screening threshold was crossed in the returned snapshot; this does not establish safety or fair value.');
  return {
    schema: 'harbor-solana-token-research/v1',
    agent: { name: 'Harbor Solana Token Research Agent', version: VERSION, author: 'José Roberto de la Vega Arvizo', affiliation: 'Harbor Crew by Work Map' },
    observed_at: new Date().toISOString(), network: 'Solana mainnet token market data; read-only public API queries', mint,
    token: { address: token.address, name: safeText(token.name, 120), symbol: safeText(token.symbol, 32), decimals: Number.isInteger(Number(token.decimals)) ? Number(token.decimals) : null, coingecko_coin_id: coinId, market_cap_usd: finitePositive(token.market_cap_usd), fdv_usd: finitePositive(token.fdv_usd), total_reserve_usd: finitePositive(token.total_reserve_in_usd) },
    price_comparison: { geckoterminal_usd: gtPriceUsd, coingecko_global_usd: coingeckoPriceUsd, gap_percent: gapPercent, definition: '100 × (GeckoTerminal Solana token price / CoinGecko global spot price − 1); no trading fees, slippage or execution simulation.' },
    liquidity: { returned_pool_count: pools.length, excluded_unmatched_pool_count: rejectedPoolCount, returned_pool_liquidity_usd: returnedPoolLiquidity || null, largest_pool_share_percent: largestPoolShare, scope: 'API-reported reserves from only the first returned page; pool relationship IDs are checked against the requested mint, but reserve values are not independently verified' },
    pools, screening_signals: signals, sources: sourceRecords,
    limits: { http_methods: ['GET'], hosts: ['api.geckoterminal.com', 'api.coingecko.com'], maximum_requests_per_run: 4, maximum_response_bytes: MAX_RESPONSE_BYTES, request_timeout_ms: REQUEST_TIMEOUT_MS, code_level_controls_only: true, operating_system_isolation_enforced: false, persistent_process: false, wallet_access: false, transactions: false, writes_to_files: false, cost_mxn: 0, cost_basis: 'Public, unauthenticated GET endpoints observed; provider rate limits and availability may change. No paid tier or API key is used by this version.' },
    disclaimer: DISCLAIMER
  };
}

async function main(argv) {
  const [mint, format] = argv;
  if (!mint || (format && format !== '--json')) { console.error('Usage: node solana-token-research.mjs <solana-mint-address> [--json]'); process.exitCode = 2; return; }
  try { const report = await research(mint); process.stdout.write(format === '--json' ? `${JSON.stringify(report, null, 2)}\n` : outputMarkdown(report)); }
  catch (error) { console.error(`Research stopped: ${safeText(error.message, 220)}`); process.exitCode = 1; }
}
main(process.argv.slice(2));
