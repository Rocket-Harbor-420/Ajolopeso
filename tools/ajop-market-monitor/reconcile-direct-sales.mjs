import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const record = JSON.parse(await readFile(new URL('../../docs/launch/ajop-direct-base-deployment-20261222.json', import.meta.url), 'utf8'));
const addresses = Object.fromEntries(Object.entries(record.launch.addresses).map(([k,v]) => [k,v.toLowerCase()]));
const team = record.roles.teamRecipient.toLowerCase();
const usdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const zero = '0x' + '0'.repeat(40);
const topics = {
  purchase: '0xf761777482b4b40d2bcc0d050cfba6829900a2d8b3484bd0244ec0feeb3db504',
  allocation: '0x2902c2711f8735422c153661cd3f7a8cdd5a98261530cef283a1b84bbb3718f1',
  transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
};
const selectors = { total: '0xcf51bfdd', team: '0x37ad4d8b', budget: '0xb1a3c0e3',
  sale: '0x6ad1fe02', locked: '0xcf309012', token: '0xfc0c546a', proceeds: '0x55b5ec64' };
const hash = /^0x[0-9a-f]{64}$/i;
const hex = n => '0x' + BigInt(n).toString(16);
const lower = value => String(value ?? '').toLowerCase();
const words = (data, count) => {
  if (!new RegExp(`^0x[0-9a-f]{${64 * count}}$`, 'i').test(data ?? '')) throw Error('invalid_event_data');
  return Array.from({length: count}, (_, i) => BigInt('0x' + data.slice(2 + 64*i, 66 + 64*i)));
};
function topicAddress(topic) {
  if (!/^0x0{24}[0-9a-f]{40}$/i.test(topic ?? '')) throw Error('invalid_address_topic');
  return '0x' + topic.slice(-40).toLowerCase();
}
function isLog(log, address, topic) {
  return !log.removed && lower(log.address) === address && lower(log.topics?.[0]) === topic;
}
function single(logs, predicate, label) {
  const matches = logs.filter(predicate);
  if (matches.length !== 1) throw Error(`expected_one_${label}`);
  return matches[0];
}
function transfer(logs, asset, from, to, amount) {
  single(logs, log => isLog(log, asset, topics.transfer) && log.topics.length === 3 &&
    topicAddress(log.topics[1]) === from && topicAddress(log.topics[2]) === to && words(log.data, 1)[0] === amount, 'transfer');
}

// A receipt proves the on-chain flow, not the commercial identity of the buyer.
export function reconcileReceipt(receipt) {
  if (receipt?.status !== '0x1' || !hash.test(receipt.transactionHash ?? '') || !hash.test(receipt.blockHash ?? '') ||
      !Array.isArray(receipt.logs)) throw Error('invalid_receipt');
  const logs = receipt.logs;
  const purchase = single(logs, l => isLog(l, addresses.sale, topics.purchase), 'purchase');
  if (purchase.topics.length !== 2) throw Error('invalid_purchase_topics');
  const buyer = topicAddress(purchase.topics[1]);
  const [gross, ajop] = words(purchase.data, 2);
  if (gross === 0n || gross % 4n !== 0n || ajop === 0n) throw Error('invalid_purchase_amount');
  const allocation = single(logs, l => isLog(l, addresses.proceeds, topics.allocation), 'allocation');
  if (allocation.topics.length !== 1) throw Error('invalid_allocation_topics');
  const [received, locked, teamAmount, budgetAmount] = words(allocation.data, 4);
  if (received !== gross || locked !== gross / 2n || teamAmount !== gross / 4n || budgetAmount !== gross / 4n) throw Error('allocation_mismatch');
  transfer(logs, usdc, buyer, addresses.proceeds, gross);
  transfer(logs, usdc, addresses.proceeds, team, teamAmount);
  transfer(logs, usdc, addresses.proceeds, addresses.budget, budgetAmount);
  transfer(logs, addresses.token, zero, buyer, ajop);
  return { transaction: lower(receipt.transactionHash), block: Number(BigInt(receipt.blockNumber)),
    blockHash: lower(receipt.blockHash), buyer, grossUsdcAtomic: String(gross), lockedUsdcAtomic: String(locked),
    teamRecipient: team, teamUsdcAtomic: String(teamAmount), budgetRecipient: addresses.budget,
    budgetUsdcAtomic: String(budgetAmount), ajopAtomic: String(ajop), externalPayment: 'unverified' };
}

async function rpc(url, method, params) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, {method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0', id:1, method, params}), signal:AbortSignal.timeout(20000)});
    if ([429, 502, 503, 504].includes(response.status) && attempt < 3) {
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      continue;
    }
    if (!response.ok) throw Error(`rpc_${new URL(url).hostname}_${method}_http_${response.status}`);
    const body = await response.json();
    if (body.error || body.result == null) throw Error(`rpc_${new URL(url).hostname}_${method}_failed`);
    return body.result;
  }
  throw Error('rpc_retry_exhausted');
}
async function call(url, address, selector, block) {
  return words(await rpc(url, 'eth_call', [{to:address, data:selector}, hex(block)]), 1)[0];
}
const providers = ['https://base.gateway.tenderly.co', 'https://base-rpc.publicnode.com'];
const finalityProviders = ['https://mainnet.base.org', 'https://base.gateway.tenderly.co'];
export async function scan({from, to} = {}) {
  const launch = Number(record.launch.block);
  const finalized = [];
  for (const url of finalityProviders) {
    if (BigInt(await rpc(url, 'eth_chainId', [])) !== 8453n) throw Error('wrong_chain');
    finalized.push(Number(BigInt((await rpc(url, 'eth_getBlockByNumber', ['finalized', false])).number)));
  }
  const limit = Math.min(...finalized);
  to ??= limit;
  from ??= Math.max(launch, to - 9999);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < launch || to < from || to > limit || to - from >= 100000) throw Error('invalid_range');
  let finalizedHash;
  for (const url of finalityProviders) {
    const boundary = await rpc(url, 'eth_getBlockByNumber', [hex(to), false]);
    if (!hash.test(boundary.hash ?? '') || (finalizedHash && finalizedHash !== lower(boundary.hash))) throw Error('finality_disagreement');
    finalizedHash = lower(boundary.hash);
  }
  const observations = [];
  for (const url of providers) {
    const boundary = await rpc(url, 'eth_getBlockByNumber', [hex(to), false]);
    if (lower(boundary.hash) !== finalizedHash) throw Error('invalid_boundary');
    const at = async (address, selector) => call(url, address, selector, to);
    if ((await at(addresses.sale, selectors.token)) !== BigInt(addresses.token) ||
        (await at(addresses.sale, selectors.proceeds)) !== BigInt(addresses.proceeds) ||
        (await at(addresses.proceeds, selectors.sale)) !== BigInt(addresses.sale) ||
        (await at(addresses.proceeds, selectors.team)) !== BigInt(team) ||
        (await at(addresses.proceeds, selectors.budget)) !== BigInt(addresses.budget)) throw Error('dependency_mismatch');
    const events = [];
    for (let start = from; start <= to; start += 9000) {
      const end = Math.min(start + 8999, to);
      const logs = await rpc(url, 'eth_getLogs', [{address:addresses.sale, topics:[topics.purchase], fromBlock:hex(start), toBlock:hex(end)}]);
      for (const log of logs) {
        if (!isLog(log, addresses.sale, topics.purchase) || !hash.test(log.transactionHash ?? '') ||
            Number(BigInt(log.blockNumber)) < start || Number(BigInt(log.blockNumber)) > end) throw Error('invalid_purchase_log');
        const receipt = await rpc(url, 'eth_getTransactionReceipt', [log.transactionHash]);
        const item = reconcileReceipt(receipt);
        if (item.transaction !== lower(log.transactionHash) || item.blockHash !== lower(log.blockHash) ||
            item.block !== Number(BigInt(log.blockNumber))) throw Error('receipt_mismatch');
        events.push(item);
      }
    }
    events.sort((a,b) => a.block - b.block || a.transaction.localeCompare(b.transaction));
    if (new Set(events.map(e => e.transaction)).size !== events.length) throw Error('duplicate_purchase_transaction');
    const gross = events.reduce((sum,e) => sum + BigInt(e.grossUsdcAtomic), 0n);
    const total = await at(addresses.sale, selectors.total);
    const before = from === launch ? 0n : await call(url, addresses.sale, selectors.total, from - 1);
    if (total < before || total - before !== gross) throw Error('sales_counter_mismatch');
    observations.push({boundary:lower(boundary.hash), total:String(total), before:String(before), events});
  }
  if (JSON.stringify(observations[0]) !== JSON.stringify(observations[1])) throw Error('rpc_disagreement');
  return { observedAt:new Date().toISOString(), chainId:8453, fromBlock:from, toBlock:to,
    endBlockHash:observations[0].boundary, providers, finalityProviders, totalUsdcAtomic:observations[0].total,
    previousTotalUsdcAtomic:observations[0].before, purchases:observations[0].events,
    note:'USDC has 6 decimals. On-chain receipts do not establish an external customer or operator control. Reconcile those separately before counting revenue.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2).map(Number);
  if (args.length !== 0 && args.length !== 2) throw Error('Usage: node reconcile-direct-sales.mjs [FROM_BLOCK TO_BLOCK]');
  try { console.log(JSON.stringify(await scan({from:args[0],to:args[1]}))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
