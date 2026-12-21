import { pathToFileURL } from 'node:url';

// Public, read-only endpoints. A matching ticker does not prove token identity.
export const probes = [
  { name: 'Bybit', url: 'https://api.bybit.com/v5/market/instruments-info?category=spot&symbol=AJOPUSDT', parse: (s, b) => s === 200 && b.retCode === 0 ? (b.result?.list ?? []).filter(x => x.baseCoin === 'AJOP') : null },
  { name: 'Binance', url: 'https://api.binance.com/api/v3/exchangeInfo?symbol=AJOPUSDT', parse: (s, b) => s === 400 && b.code === -1121 ? [] : s === 200 && Array.isArray(b.symbols) ? b.symbols.filter(x => x.baseAsset === 'AJOP') : null },
  { name: 'Coinbase USD', url: 'https://api.exchange.coinbase.com/products/AJOP-USD', parse: (s, b) => s === 404 ? [] : s === 200 && b.id === 'AJOP-USD' ? [b] : null },
  { name: 'Coinbase USDC', url: 'https://api.exchange.coinbase.com/products/AJOP-USDC', parse: (s, b) => s === 404 ? [] : s === 200 && b.id === 'AJOP-USDC' ? [b] : null },
  { name: 'Kraken', url: 'https://api.kraken.com/0/public/AssetPairs?pair=AJOPUSD', parse: (s, b) => s === 200 && Array.isArray(b.error) ? (b.error.some(x => /Unknown asset pair/i.test(x)) ? [] : b.error.length ? null : Object.values(b.result ?? {})) : null },
  { name: 'Gate', url: 'https://api.gateio.ws/api/v4/spot/currency_pairs/AJOP_USDT', parse: (s, b) => (s === 404 && b.label === 'CURRENCY_NOT_FOUND') || (s === 400 && b.label === 'INVALID_CURRENCY' && /\bAJOP\b/.test(b.message ?? '')) ? [] : s === 200 && b.base === 'AJOP' ? [b] : null },
  { name: 'MEXC', url: 'https://api.mexc.com/api/v3/exchangeInfo?symbol=AJOPUSDT', parse: (s, b) => s === 200 && Array.isArray(b.symbols) ? b.symbols.filter(x => x.baseAsset === 'AJOP') : s === 400 && b.code === -1121 ? [] : null },
  { name: 'CoinGecko search', url: 'https://api.coingecko.com/api/v3/search?query=Ajolopeso', parse: (s, b) => s === 200 && Array.isArray(b.coins) ? b.coins.filter(x => String(x.name).toLowerCase() === 'ajolopeso' && String(x.symbol).toUpperCase() === 'AJOP') : null },
];

export async function checkProbe(probe, fetcher = fetch) {
  const base = { venue: probe.name, url: probe.url };
  try {
    const response = await fetcher(probe.url, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
    let body;
    try { body = await response.json(); } catch { return { ...base, state: 'inconclusive', httpStatus: response.status, reason: 'non_json_response' }; }
    const matches = probe.parse(response.status, body);
    if (matches === null) return { ...base, state: 'inconclusive', httpStatus: response.status, reason: 'unexpected_or_restricted_response' };
    return { ...base, state: matches.length ? 'candidate_requires_identity_verification' : 'no_match_in_queried_route', httpStatus: response.status,
      candidates: matches.map(x => ({ symbol: x.symbol ?? x.id ?? x.currency_pair ?? x.wsname ?? null, status: x.status ?? x.trade_status ?? null })) };
  } catch (error) {
    return { ...base, state: 'inconclusive', reason: error.name === 'TimeoutError' ? 'timeout' : 'network_error' };
  }
}

export async function report(fetcher = fetch) {
  const results = await Promise.all(probes.map(p => checkProbe(p, fetcher)));
  return { observedAt: new Date().toISOString(), scope: 'Public endpoints and specified pairs only. A ticker match requires canonical chain and contract verification.', results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await report(), null, 2));
}
