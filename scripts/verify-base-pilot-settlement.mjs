import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const RECIPIENT = "0x556ca364ea9512fca9e501349630eff15f16b9a9";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const address = x => typeof x === "string" && /^0x[0-9a-f]{40}$/i.test(x) && !/^0x0{40}$/i.test(x);
const hash = x => typeof x === "string" && /^0x[0-9a-f]{64}$/i.test(x);
const qty = x => { if (typeof x !== "string" || !/^0x[0-9a-f]+$/i.test(x)) throw Error("invalid_rpc_quantity"); return BigInt(x); };
const lower = x => typeof x === "string" ? x.toLowerCase() : "";
const word = x => x.slice(2).toLowerCase().padStart(64, "0");

// Evidence only. The caller must separately authenticate the merchant export,
// establish payer consent and external attribution, and review duplicate claims.
export async function verifyPilotSettlement(order, expectedPayer, urls, fetchImpl = fetch) {
  if (!order || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(order.id || "") ||
      order.status !== "confirmed" || order.chainId !== 8453 || lower(order.tokenAddress) !== USDC ||
      lower(order.recipient) !== RECIPIENT || order.amountAtomic !== "10000" ||
      !address(expectedPayer) || lower(expectedPayer) === RECIPIENT || lower(order.payer) !== lower(expectedPayer) ||
      (order.paymentMethod && order.paymentMethod !== "direct") || !hash(order.transactionHash) ||
      typeof order.confirmedBlock !== "string" || !/^[1-9][0-9]*$/.test(order.confirmedBlock)) throw Error("invalid_pilot_order");
  const proof = await verifyBaseUsdcTransfer({ transactionHash: order.transactionHash,
    confirmedBlock: order.confirmedBlock, amountAtomic: order.amountAtomic }, expectedPayer, urls, fetchImpl);
  return { ...proof, orderId: order.id };
}

// Read-only verification of an exact, direct USDC transfer to the operator.
// The agreed amount and payer must come from an independently reviewed invoice.
export async function verifyBaseUsdcTransfer(transfer, expectedPayer, urls, fetchImpl = fetch) {
  if (!transfer || !hash(transfer.transactionHash) || !address(expectedPayer) || lower(expectedPayer) === RECIPIENT ||
      typeof transfer.amountAtomic !== "string" || !/^[1-9][0-9]{0,77}$/.test(transfer.amountAtomic) ||
      BigInt(transfer.amountAtomic) >= 2n ** 256n || typeof transfer.confirmedBlock !== "string" ||
      !/^[1-9][0-9]{0,19}$/.test(transfer.confirmedBlock)) throw Error("invalid_transfer_claim");
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(u => {
    try { const p = new URL(u); return p.protocol !== "https:" || !!p.username || !!p.password || !!p.hash; } catch { return true; }
  }) || new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("two_https_origins_required");
  const txHash = lower(transfer.transactionHash), payer = lower(expectedPayer), block = BigInt(transfer.confirmedBlock);
  const amount = BigInt(transfer.amountAtomic);
  const hexBlock = "0x" + block.toString(16);
  const data = "0xa9059cbb" + word(RECIPIENT) + amount.toString(16).padStart(64, "0");
  async function inspect(url) {
    async function rpc(method, params) {
      if (!["eth_chainId", "eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_getBlockByNumber"].includes(method)) throw Error("method_not_allowed");
      try {
        const r = await fetchImpl(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
          headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
        const j = await r.json();
        if (!r.ok || j.id !== 1 || j.error || !Object.hasOwn(j, "result")) throw Error();
        return j.result;
      } catch { throw Error("rpc_unavailable_" + method); }
    }
    const [chain, tx, receipt, canonical, finalized] = await Promise.all([
      rpc("eth_chainId", []), rpc("eth_getTransactionByHash", [txHash]), rpc("eth_getTransactionReceipt", [txHash]),
      rpc("eth_getBlockByNumber", [hexBlock, false]), rpc("eth_getBlockByNumber", ["finalized", false])]);
    if (qty(chain) !== 8453n || !tx || !receipt || !canonical || !finalized ||
        lower(tx.hash) !== txHash || lower(receipt.transactionHash) !== txHash || receipt.status !== "0x1" ||
        lower(tx.from) !== payer || lower(tx.to) !== USDC || qty(tx.value) !== 0n || lower(tx.input) !== data ||
        qty(tx.blockNumber) !== block || qty(receipt.blockNumber) !== block || qty(canonical.number) !== block ||
        !hash(canonical.hash) || lower(tx.blockHash) !== lower(canonical.hash) || lower(receipt.blockHash) !== lower(canonical.hash) ||
        !hash(finalized.hash) || qty(finalized.number) < block ||
        (qty(finalized.number) === block && lower(finalized.hash) !== lower(canonical.hash)) ||
        !Array.isArray(receipt.logs)) throw Error("settlement_not_finalized_or_mismatch");
    const matches = receipt.logs.filter(l => lower(l.address) === USDC && Array.isArray(l.topics) && l.topics.length === 3 &&
      lower(l.topics[0]) === TRANSFER && lower(l.topics[1]) === "0x" + word(payer) &&
      lower(l.topics[2]) === "0x" + word(RECIPIENT) && /^0x[0-9a-f]{64}$/i.test(l.data || "") && qty(l.data) === amount && !l.removed);
    if (matches.length !== 1) throw Error("transfer_event_mismatch");
    return { blockHash: lower(canonical.hash), logIndex: qty(matches[0].logIndex).toString(), finalizedBlock: qty(finalized.number).toString() };
  }
  const evidence = await Promise.all(urls.map(inspect));
  if (evidence[0].blockHash !== evidence[1].blockHash || evidence[0].logIndex !== evidence[1].logIndex) throw Error("rpc_disagreement");
  return { observedAt: new Date().toISOString(), chainId: 8453, token: USDC, recipient: RECIPIENT,
    payer, amountAtomic: amount.toString(), transactionHash: txHash, confirmedBlock: block.toString(), blockHash: evidence[0].blockHash,
    logIndex: evidence[0].logIndex, providers: evidence.map((e, i) => ({ origin: new URL(urls[i]).origin, finalizedBlock: e.finalizedBlock })),
    chainSettlementVerified: true, externalAttributionVerified: false, revenueRecognized: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const input = process.argv[2] === "--stdin" ? await new Promise((resolve, reject) => {
      let s = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", c => { s += c; if (s.length > 65536) reject(Error("input_too_large")); });
      process.stdin.on("end", () => resolve(s)); process.stdin.on("error", reject);
    }) : await readFile(process.argv[2], "utf8");
    const { order, expectedPayer } = JSON.parse(input.replace(/^\uFEFF/, ""));
    const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org", process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
    console.log(JSON.stringify(await verifyPilotSettlement(order, expectedPayer, urls), null, 2));
  } catch (e) { console.error(String(e.message)); process.exitCode = 1; }
}
