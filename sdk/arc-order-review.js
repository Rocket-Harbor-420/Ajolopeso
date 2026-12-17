import { inspectArcUsdcReceipt } from './arc-usdc-inspector.js';

const ADDRESS = /^0x[0-9a-f]{40}$/i;
const HASH = /^0x[0-9a-f]{64}$/i;
const ZERO = '0x' + '0'.repeat(40);
const SCALE = 10n ** 12n;

function validateOrder(order, requirePayer) {
  if (!order || typeof order.orderId !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(order.orderId) ||
      !HASH.test(order.transactionHash ?? '') || !ADDRESS.test(order.recipient ?? '') || order.recipient.toLowerCase() === ZERO ||
      (requirePayer && !order.payer) ||
      (order.payer != null && (!ADDRESS.test(order.payer) || order.payer.toLowerCase() === ZERO ||
        order.payer.toLowerCase() === order.recipient.toLowerCase())) ||
      typeof order.amountAtomic6 !== 'string' || !/^[1-9][0-9]{0,23}$/.test(order.amountAtomic6)) {
    throw new TypeError('arc_invalid_order');
  }
}

/** Internal shared review. A candidate never credits an order or transfers funds. */
export async function reviewArcOrder(order, { chainId, rpcUrls, fetchImpl = globalThis.fetch } = {}) {
  if (![5042, 5042002].includes(chainId)) throw new TypeError('arc_invalid_chain');
  validateOrder(order, chainId === 5042);
  if (!Array.isArray(rpcUrls) || rpcUrls.length !== 2) throw new TypeError('arc_two_rpc_urls_required');
  let endpoints;
  try { endpoints = rpcUrls.map(value => new URL(value)); } catch { throw new TypeError('arc_invalid_rpc_urls'); }
  if (endpoints.some(url => url.protocol !== 'https:' || url.username || url.password) ||
      endpoints[0].origin === endpoints[1].origin) throw new TypeError('arc_distinct_https_rpc_origins_required');
  const results = await Promise.allSettled(rpcUrls.map(rpcUrl => inspectArcUsdcReceipt({
    rpcUrl, chainId, transactionHash: order.transactionHash, fetchImpl,
  })));
  if (results.some(result => result.status !== 'fulfilled')) return { state: 'inconclusive', credited: false };
  const [a, b] = results.map(result => result.value);
  if (a.state !== b.state) return { state: 'inconclusive', credited: false };
  if (a.state !== 'observed_finalized') return { state: a.state, credited: false };
  if (a.blockHash !== b.blockHash || a.blockNumber !== b.blockNumber ||
      JSON.stringify(a.transfers) !== JSON.stringify(b.transfers)) return { state: 'inconclusive', credited: false };
  const matches = a.transfers.filter(transfer => transfer.kind === 'transfer' &&
    transfer.to === order.recipient.toLowerCase() &&
    (!order.payer || transfer.from === order.payer.toLowerCase()) &&
    BigInt(transfer.amountAtomic18) === BigInt(order.amountAtomic6) * SCALE);
  if (matches.length !== 1) return { state: matches.length ? 'ambiguous' : 'mismatch', credited: false };
  const transfer = matches[0];
  return {
    state: 'match_candidate', credited: false, orderId: order.orderId, chainId,
    transactionHash: order.transactionHash.toLowerCase(), blockHash: a.blockHash, blockNumber: a.blockNumber,
    receiptKey: `${chainId}:${order.transactionHash.toLowerCase()}:${transfer.logIndex}`,
    transfer,
  };
}
