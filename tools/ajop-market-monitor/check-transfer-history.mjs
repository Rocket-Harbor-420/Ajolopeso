import { pathToFileURL } from 'node:url';

const TOKEN = '0x0b4240bf0fbb03e5860a0ca5f9305f72a8a4395b';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO = '0x' + '0'.repeat(40);
const HASH = /^0x[0-9a-f]{64}$/i;
const hex = n => '0x' + n.toString(16);
const address = topic => {
  if (!/^0x0{24}[0-9a-f]{40}$/i.test(topic)) throw Error('invalid_address_topic');
  return '0x' + topic.slice(-40).toLowerCase();
};

export function classify(log) {
  if (log.removed || log.address?.toLowerCase() !== TOKEN || log.topics?.length !== 3 ||
      log.topics[0].toLowerCase() !== TRANSFER || !HASH.test(log.data) ||
      !HASH.test(log.transactionHash) || !HASH.test(log.blockHash)) throw Error('invalid_transfer_log');
  const from = address(log.topics[1]), to = address(log.topics[2]);
  if (from === ZERO && to === ZERO) throw Error('invalid_zero_transfer');
  return {
    kind: from === ZERO ? 'mint' : to === ZERO ? 'burn' : 'transfer',
    from, to, amountAtomic: BigInt(log.data).toString(),
    block: Number(BigInt(log.blockNumber)), blockHash: log.blockHash.toLowerCase(),
    transaction: log.transactionHash.toLowerCase(), logIndex: Number(BigInt(log.logIndex))
  };
}

async function rpc(url, method, params) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Error('http_' + res.status);
  const body = await res.json();
  if (body.error || body.result === undefined || body.result === null) throw Error(JSON.stringify(body.error ?? 'missing_result'));
  return body.result;
}

export async function history(start = 73655947, end = 73679174) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start ||
      end - start > 100000) throw Error('invalid_range');
  const urls = ['https://base.gateway.tenderly.co', 'https://base-rpc.publicnode.com'];
  // Some log providers expose a lagging finalized tag. Independently establish
  // finality with the Base RPC and Tenderly, and compare the boundary hash.
  const finalityUrls = ['https://mainnet.base.org', urls[0]];
  let finalizedBoundary;
  for (const url of finalityUrls) {
    if (BigInt(await rpc(url, 'eth_chainId', [])) !== 8453n) throw Error('wrong_chain');
    const finalized = await rpc(url, 'eth_getBlockByNumber', ['finalized', false]);
    if (BigInt(finalized.number) < BigInt(end)) throw Error('range_not_finalized');
    const boundary = await rpc(url, 'eth_getBlockByNumber', [hex(end), false]);
    if (finalizedBoundary && finalizedBoundary !== boundary.hash.toLowerCase()) throw Error('finality_disagreement');
    finalizedBoundary = boundary.hash.toLowerCase();
  }
  const results = [];
  for (const url of urls) {
    if (BigInt(await rpc(url, 'eth_chainId', [])) !== 8453n) throw Error('wrong_chain');
    const boundary = await rpc(url, 'eth_getBlockByNumber', [hex(end), false]);
    if (boundary.hash.toLowerCase() !== finalizedBoundary) throw Error('boundary_disagreement');
    const events = [];
    for (let i = start; i <= end; i += 9000) {
      const logs = await rpc(url, 'eth_getLogs', [{ address: TOKEN, topics: [TRANSFER],
        fromBlock: hex(i), toBlock: hex(Math.min(i + 8999, end)) }]);
      for (const log of logs) {
        const event = classify(log);
        if (event.block < i || event.block > Math.min(i + 8999, end)) throw Error('event_outside_range');
        events.push(event);
      }
    }
    events.sort((a,b) => a.block - b.block || a.logIndex - b.logIndex);
    results.push({ boundaryHash: boundary.hash.toLowerCase(), events });
  }
  if (JSON.stringify(results[0]) !== JSON.stringify(results[1])) throw Error('rpc_disagreement');
  const { boundaryHash, events } = results[0];
  return { observedAt: new Date().toISOString(), chainId: 8453, token: TOKEN, fromBlock: start, toBlock: end,
    endBlockHash: boundaryHash, providers: urls, finalityProviders: finalityUrls, counts: {
      mint: events.filter(e => e.kind === 'mint').length,
      burn: events.filter(e => e.kind === 'burn').length,
      transfer: events.filter(e => e.kind === 'transfer').length
    }, events, limits: 'ERC-20 Transfer logs in this finalized block range only. Transfers do not establish sales, buyers or market prices.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2).map(Number);
  try { console.log(JSON.stringify(await history(...args), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
