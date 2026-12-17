import { requestReadOnlyRpc } from "./read-only-rpc.js";

// Arc's native USDC system log covers both native and ERC-20 transfers.
// The ERC-20 predeploy emits a second, 6-decimal log for the same movement.
export const ARC_USDC_SYSTEM_EMITTER = "0xfffffffffffffffffffffffffffffffffffffffe";
export const ARC_USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x" + "0".repeat(40);
const HASH = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x[0-9a-f]+$/i;
const CHAINS = new Set([5042, 5042002]);

function quantity(value) {
  if (typeof value !== "string" || !QUANTITY.test(value)) throw new Error("arc_invalid_quantity");
  return BigInt(value);
}
function topicAddress(value) {
  if (typeof value !== "string" || !/^0x0{24}[0-9a-f]{40}$/i.test(value)) throw new Error("arc_invalid_address_topic");
  return "0x" + value.slice(-40).toLowerCase();
}
function format18(amount) {
  const unit = 10n ** 18n;
  const fraction = (amount % unit).toString().padStart(18, "0").replace(/0+$/, "");
  return (amount / unit).toString() + (fraction ? "." + fraction : "");
}

/** Decode only the canonical system stream. Never add the ERC-20 mirror. */
export function decodeArcUsdcTransfers(logs, transactionHash) {
  if (!Array.isArray(logs) || typeof transactionHash !== "string" || !HASH.test(transactionHash)) {
    throw new Error("arc_invalid_receipt_logs");
  }
  const transfers = [];
  const indexes = new Set();
  for (const log of logs) {
    if (String(log?.address).toLowerCase() !== ARC_USDC_SYSTEM_EMITTER ||
        String(log?.topics?.[0]).toLowerCase() !== TRANSFER) continue;
    if (log.removed === true || (log.transactionHash && String(log.transactionHash).toLowerCase() !== transactionHash.toLowerCase()) ||
        !Array.isArray(log.topics) || log.topics.length !== 3 || typeof log.data !== "string" || !HASH.test(log.data)) {
      throw new Error("arc_invalid_system_transfer");
    }
    const index = quantity(log.logIndex).toString();
    if (indexes.has(index)) throw new Error("arc_duplicate_log_index");
    indexes.add(index);
    const from = topicAddress(log.topics[1]), to = topicAddress(log.topics[2]);
    const amount = BigInt(log.data);
    if (amount === 0n || from === to) throw new Error("arc_invalid_system_transfer");
    transfers.push({ logIndex: index, from, to, amountAtomic18: amount.toString(),
      amountUsdc: format18(amount), kind: from === ZERO ? "mint" : to === ZERO ? "burn" : "transfer" });
  }
  return transfers;
}

/** Confirm the system stream agrees with the six-decimal ERC-20 payment. */
export function assertArcUsdcSystemPayment(logs, transactionHash, { payer, recipient, amountAtomic6 }) {
  const expected = BigInt(amountAtomic6) * 10n ** 12n;
  if (expected <= 0n) throw new Error("arc_invalid_payment_amount");
  const matches = decodeArcUsdcTransfers(logs, transactionHash).filter(transfer =>
    transfer.kind === "transfer" && transfer.from === payer.toLowerCase() &&
    transfer.to === recipient.toLowerCase() && BigInt(transfer.amountAtomic18) === expected);
  if (matches.length !== 1) throw new Error("arc_system_payment_mismatch");
}

/**
 * Read-only receipt inspection. A result is evidence for review, never a
 * merchant credit. This does not establish payer authorization or order identity.
 */
export async function inspectArcUsdcReceipt({ rpcUrl, chainId, transactionHash, fetchImpl = globalThis.fetch }) {
  if (!CHAINS.has(chainId) || typeof transactionHash !== "string" || !HASH.test(transactionHash)) {
    throw new Error("arc_invalid_request");
  }
  const rpc = (method, params) => requestReadOnlyRpc(rpcUrl, method, params, fetchImpl);
  if (quantity(await rpc("eth_chainId", [])) !== BigInt(chainId)) throw new Error("arc_chain_mismatch");
  const receipt = await rpc("eth_getTransactionReceipt", [transactionHash]);
  if (!receipt) return { state: "not_found", chainId, transactionHash };
  if (String(receipt.transactionHash).toLowerCase() !== transactionHash.toLowerCase() || receipt.status !== "0x1" ||
      typeof receipt.blockHash !== "string" || !HASH.test(receipt.blockHash)) throw new Error("arc_invalid_receipt");
  const height = quantity(receipt.blockNumber);
  const [canonical, finalized] = await Promise.all([
    rpc("eth_getBlockByNumber", [receipt.blockNumber, false]),
    rpc("eth_getBlockByNumber", ["finalized", false]),
  ]);
  if (!canonical || String(canonical.hash).toLowerCase() !== receipt.blockHash.toLowerCase() ||
      quantity(canonical.number) !== height) return { state: "canonicality_pending", chainId, transactionHash };
  if (!finalized || quantity(finalized.number) < height) return { state: "finality_pending", chainId, transactionHash };
  return { state: "observed_finalized", chainId, transactionHash, blockNumber: height.toString(),
    blockHash: receipt.blockHash.toLowerCase(), transfers: decodeArcUsdcTransfers(receipt.logs, transactionHash),
    credited: false };
}
