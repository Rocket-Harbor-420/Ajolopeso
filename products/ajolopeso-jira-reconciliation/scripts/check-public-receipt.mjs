import { verifyPayment } from '../src/verify.mjs';

// Read public logs only. A matching transfer is not an Ajolopeso customer payment.
const provider = 'https://base.nodely.dev';
const token = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const topic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
async function rpc(method, params) {
  const response = await fetch(provider, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body = await response.json();
  if (!response.ok || body.error || !Object.hasOwn(body, 'result')) throw new Error('Public RPC unavailable.');
  return body.result;
}
const head = await rpc('eth_getBlockByNumber', ['finalized', false]);
const height = BigInt(head.number);
const logs = await rpc('eth_getLogs', [{ address: token, topics: [topic],
  fromBlock: '0x' + (height - 9n).toString(16), toBlock: '0x' + height.toString(16) }]);
const log = logs.find(item => !item.removed && item.topics?.length === 3 && BigInt(item.data) > 0n &&
  !/^0x0{64}$/i.test(item.topics[2]));
if (!log) throw new Error('No suitable public transfer in the sampled finalized blocks.');
const result = await verifyPayment({ order: 'PUBLIC-RECEIPT-CHECK', recipient: '0x' + log.topics[2].slice(-40),
  amount: BigInt(log.data).toString(), transaction: log.transactionHash });
console.log(JSON.stringify({ ...result, purpose: 'Public receipt integration check only', revenueRecognized: false }, null, 2));
