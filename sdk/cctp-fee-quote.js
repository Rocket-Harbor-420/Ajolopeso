// Read-only Circle CCTP V2 fee quotes. No wallet, signing or transfer capability.
export const CCTP_DOMAINS = Object.freeze({ ethereum: 0, arbitrum: 3, base: 6, polygon: 7, arc: 26 });
const API = Object.freeze({ mainnet: 'https://iris-api.circle.com', testnet: 'https://iris-api-sandbox.circle.com' });
const BPS_SCALE = 1_000_000n;

function decimalUnits(value, decimals, error) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)(\.\d+)?$/.test(value) || value.length > 90) throw Error(error);
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > decimals) throw Error(error);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, '0') || '0');
}

/** Quote protocol fees only. Gas, relay, FX and other costs are excluded.
 * Circle's minimumFee is in basis points. Estimates round up to USDC subunits.
 */
export async function quoteCctpUsdcFees({ source, destination, amountUsdc, environment = 'mainnet', fetchImpl = globalThis.fetch }) {
  if (!Object.hasOwn(CCTP_DOMAINS, source) || !Object.hasOwn(CCTP_DOMAINS, destination) || source === destination ||
      !Object.hasOwn(API, environment)) throw Error('cctp_invalid_route');
  const amount = decimalUnits(amountUsdc, 6, 'cctp_invalid_amount');
  if (amount === 0n || amount >= 2n ** 256n) throw Error('cctp_invalid_amount');
  const url = `${API[environment]}/v2/burn/USDC/fees/${CCTP_DOMAINS[source]}/${CCTP_DOMAINS[destination]}`;
  let rows;
  try {
    const response = await fetchImpl(url, { method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error();
    rows = await response.json();
  } catch { throw Error('cctp_quote_unavailable'); }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 8) throw Error('cctp_invalid_quote');
  const seen = new Set();
  const quotes = rows.map(row => {
    if (!row || ![1000, 2000].includes(row.finalityThreshold) || seen.has(row.finalityThreshold) ||
        typeof row.minimumFee !== 'number' || !Number.isFinite(row.minimumFee)) throw Error('cctp_invalid_quote');
    seen.add(row.finalityThreshold);
    const bps = decimalUnits(String(row.minimumFee), 6, 'cctp_invalid_quote');
    if (bps > 10_000n * BPS_SCALE) throw Error('cctp_invalid_quote');
    const divisor = 10_000n * BPS_SCALE;
    const fee = (amount * bps + divisor - 1n) / divisor;
    return { finalityThreshold: row.finalityThreshold, minimumFeeBps: String(row.minimumFee), estimatedFeeAtomic: fee.toString() };
  });
  return { source, destination, environment, amountAtomic: amount.toString(), quotes, observedAt: new Date().toISOString(),
    sourceUrl: url, transactionCreated: false, credited: false, excludes: ['gas', 'relay', 'other fees'] };
}
