const TOKEN = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const PROVIDERS = ['https://base.nodely.dev', 'https://base-rpc.publicnode.com'];
const HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const QUANTITY = /^0x[0-9a-f]+$/i;

export function validateInput(input) {
  const { order, recipient, amount, transaction } = input ?? {};
  if (typeof order !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/.test(order) ||
      !ADDRESS.test(recipient ?? '') || /^0x0{40}$/i.test(recipient) ||
      typeof amount !== 'string' || !/^[1-9][0-9]{0,77}$/.test(amount) || BigInt(amount) >= 2n ** 256n ||
      !HASH.test(transaction ?? '')) throw new Error('Enter a valid order reference, recipient, atomic amount and transaction hash.');
  return { order, recipient: recipient.toLowerCase(), amount, transaction: transaction.toLowerCase() };
}

export async function verifyPayment(input, fetchImpl = fetch) {
  const expected = validateInput(input);
  async function rpc(provider, method, params) {
    const response = await fetchImpl(provider, { method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Provider unavailable.');
    const body = await response.json();
    if (body.error || !Object.hasOwn(body, 'result')) throw new Error('Provider unavailable.');
    return body.result;
  }
  const results = await Promise.all(PROVIDERS.map(async provider => {
    const [chain, receipt, finalized] = await Promise.all([
      rpc(provider, 'eth_chainId', []), rpc(provider, 'eth_getTransactionReceipt', [expected.transaction]),
      rpc(provider, 'eth_getBlockByNumber', ['finalized', false]),
    ]);
    if (!QUANTITY.test(chain ?? '') || BigInt(chain) !== 8453n || !receipt ||
        receipt.transactionHash?.toLowerCase() !== expected.transaction || receipt.status !== '0x1' ||
        !QUANTITY.test(receipt.blockNumber ?? '') || !HASH.test(receipt.blockHash ?? '') ||
        !QUANTITY.test(finalized?.number ?? '') || BigInt(receipt.blockNumber) > BigInt(finalized.number)) {
      throw new Error('Transaction is missing, unsuccessful, unfinalized or on the wrong network.');
    }
    const block = await rpc(provider, 'eth_getBlockByNumber', [receipt.blockNumber, false]);
    if (block?.hash?.toLowerCase() !== receipt.blockHash.toLowerCase()) throw new Error('Receipt block is not canonical.');
    const recipientTopic = '0x' + expected.recipient.slice(2).padStart(64, '0');
    const matches = (receipt.logs ?? []).filter(log => !log.removed && log.address?.toLowerCase() === TOKEN &&
      log.topics?.length === 3 && log.topics[0]?.toLowerCase() === TRANSFER &&
      /^0x0{24}[0-9a-f]{40}$/i.test(log.topics[1] ?? '') &&
      !/^0x0{64}$/i.test(log.topics[1]) && log.topics[1].toLowerCase() !== recipientTopic &&
      log.topics[2]?.toLowerCase() === recipientTopic &&
      HASH.test(log.data ?? '') && BigInt(log.data) === BigInt(expected.amount));
    if (matches.length !== 1 || !QUANTITY.test(matches[0].logIndex ?? '')) throw new Error('No unique matching USDC transfer was found.');
    return { block: BigInt(receipt.blockNumber).toString(), blockHash: receipt.blockHash.toLowerCase(),
      logIndex: BigInt(matches[0].logIndex).toString() };
  }));
  if (JSON.stringify(results[0]) !== JSON.stringify(results[1])) throw new Error('Providers disagree on the receipt.');
  return { ...expected, chainId: 8453, token: TOKEN, ...results[0], checkedAt: new Date().toISOString(),
    limitation: 'Matching public transfer only. Order ownership and duplicate use across issues require separate review.' };
}
