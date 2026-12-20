import { pathToFileURL } from "node:url";

export const RECIPIENT = "0x556cA364EA9512fca9E501349630EfF15f16B9a9";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const hex = n => "0x" + n.toString(16);
const word = /^0x[0-9a-f]{64}$/i;
const quantity = /^0x[0-9a-f]+$/i;

export async function scanIncoming({ urls, from, to, windowSize = 100, fetchImpl = fetch }) {
  if (!Array.isArray(urls) || urls.length !== 2 ||
      urls.some(u => new URL(u).protocol !== "https:") ||
      new Set(urls.map(u => new URL(u).origin)).size !== 2 ||
      typeof from !== "bigint" || typeof to !== "bigint" ||
      from < 0n || to < from || to - from >= 20000n ||
      !Number.isInteger(windowSize) || windowSize < 1 || windowSize > 1000) {
    throw Error("Two distinct HTTPS providers and a bounded block range are required.");
  }
  async function rpc(url, method, params) {
    try {
      const r = await fetchImpl(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        redirect: "error", signal: AbortSignal.timeout(12000)
      });
      const j = await r.json();
      if (!r.ok || j.error || j.id !== 1 || !Object.hasOwn(j, "result")) throw Error();
      return j.result;
    } catch { throw Error("RPC unavailable."); }
  }
  const providers = await Promise.all(urls.map(async url => {
    const chain = await rpc(url, "eth_chainId", []);
    const finalized = await rpc(url, "eth_getBlockByNumber", ["finalized", false]);
    if (BigInt(chain) !== 8453n || !quantity.test(finalized?.number ?? "") ||
        BigInt(finalized.number) < to) throw Error("Range is not finalized on Base.");
    // Compare the same finalized block across providers before trusting log agreement.
    const anchor = await rpc(url, "eth_getBlockByNumber", [hex(to), false]);
    if (!quantity.test(anchor?.number ?? "") || BigInt(anchor.number) !== to || !word.test(anchor?.hash ?? "")) {
      throw Error("Finalized anchor unavailable.");
    }
    const logs = [], failedRanges = [];
    const window = BigInt(windowSize);
    for (let n = from; n <= to; n += window) {
      const end = n + window - 1n < to ? n + window - 1n : to;
      try {
        const rows = await rpc(url, "eth_getLogs", [{
          address: USDC, fromBlock: hex(n), toBlock: hex(end),
          topics: [TRANSFER, null, "0x" + RECIPIENT.slice(2).toLowerCase().padStart(64, "0")]
        }]);
        if (!Array.isArray(rows)) throw Error();
        const batch = [];
        for (const x of rows) {
          if (x.removed || !word.test(x.transactionHash) || !word.test(x.data) ||
              !quantity.test(x.blockNumber) || !quantity.test(x.logIndex) ||
              x.address?.toLowerCase() !== USDC.toLowerCase() ||
              x.topics?.length !== 3 || !x.topics.every(t => word.test(t)) ||
              x.topics[0].toLowerCase() !== TRANSFER ||
              x.topics[2].slice(-40).toLowerCase() !== RECIPIENT.slice(2).toLowerCase() ||
              BigInt(x.blockNumber) < n || BigInt(x.blockNumber) > end) throw Error();
          batch.push({
            transactionHash: x.transactionHash.toLowerCase(),
            block: BigInt(x.blockNumber).toString(),
            logIndex: BigInt(x.logIndex).toString(),
            from: "0x" + x.topics[1].slice(-40).toLowerCase(),
            amountAtomic: BigInt(x.data).toString()
          });
        }
        logs.push(...batch);
      } catch { failedRanges.push([n.toString(), end.toString()]); }
    }
    const keys = logs.map(x => x.transactionHash + ":" + x.logIndex);
    return {
      origin: new URL(url).origin,
      anchorHash: anchor.hash.toLowerCase(),
      complete: failedRanges.length === 0 && new Set(keys).size === keys.length,
      failedRanges, logs
    };
  }));
  const normalized = p => JSON.stringify([...p.logs].sort((a, b) =>
    (a.transactionHash + ":" + a.logIndex).localeCompare(b.transactionHash + ":" + b.logIndex)));
  const agreed = providers.every(p => p.complete && p.anchorHash === providers[0].anchorHash) &&
    normalized(providers[0]) === normalized(providers[1]);
  return {
    observedAt: new Date().toISOString(), chainId: 8453, token: USDC, recipient: RECIPIENT,
    fromBlock: from.toString(), toBlock: to.toString(), providers, agreed,
    attribution: "Not established by transfer logs. Reconcile against an external source before recording income."
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) throw Error("Pass inclusive finalized block numbers.");
  console.log(JSON.stringify(await scanIncoming({
    urls: [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL],
    from: BigInt(from), to: BigInt(to)
  }), null, 2));
}
