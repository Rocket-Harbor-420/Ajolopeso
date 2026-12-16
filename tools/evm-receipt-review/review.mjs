import { pathToFileURL } from "node:url";

const addressPattern = /^0x[0-9a-f]{40}$/i;
const hashPattern = /^0x[0-9a-f]{64}$/i;
const hexPattern = /^0x[0-9a-f]+$/i;
export const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const address = value => typeof value === "string" && addressPattern.test(value) ? value.toLowerCase() : null;
const hash = value => typeof value === "string" && hashPattern.test(value) ? value.toLowerCase() : null;
const quantity = value => {
  if (typeof value !== "string" || !hexPattern.test(value)) throw new Error("Invalid RPC quantity");
  return BigInt(value);
};

export function validateOrder(order) {
  if (!order || !Number.isSafeInteger(order.chainId) || order.chainId < 1 ||
      !hash(order.txHash) || !address(order.recipient) ||
      typeof order.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(order.amountAtomic) ||
      !Number.isSafeInteger(order.minConfirmations) || order.minConfirmations < 1 ||
      (order.token != null && !address(order.token)) ||
      (order.payer != null && !address(order.payer))) {
    throw new Error("Invalid order: chainId, txHash, recipient, amountAtomic and minConfirmations are required");
  }
}

export async function review(order, rpc, now = () => new Date().toISOString()) {
  validateOrder(order);
  const base = { chainId: order.chainId, txHash: order.txHash.toLowerCase(), observedAt: now() };
  const result = (status, reason, detail = {}) => ({ ...base, status, reason, ...detail });
  try {
    const chain = quantity(await rpc("eth_chainId"));
    if (chain !== BigInt(order.chainId)) return result("DISCREPANCIA", "wrong_chain", { observedChainId: chain.toString() });
    const receipt = await rpc("eth_getTransactionReceipt", [order.txHash]);
    if (!receipt) return result("PENDIENTE", "receipt_missing");
    if (hash(receipt.transactionHash) !== hash(order.txHash)) return result("INCONCLUSO", "receipt_hash_mismatch");
    if (receipt.status === "0x0") return result("DISCREPANCIA", "transaction_failed");
    if (receipt.status !== "0x1" || !hash(receipt.blockHash)) return result("INCONCLUSO", "invalid_receipt");
    const block = quantity(receipt.blockNumber);
    const head = quantity(await rpc("eth_blockNumber"));
    if (head < block) return result("INCONCLUSO", "head_before_receipt");
    // Check the canonical block at the receipt height to detect a stale receipt.
    const canonical = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
    if (!canonical || hash(canonical.hash) !== hash(receipt.blockHash)) return result("INCONCLUSO", "block_not_canonical");
    const confirmations = head - block + 1n;
    const detail = { blockNumber: block.toString(), blockHash: receipt.blockHash, confirmations: confirmations.toString() };
    if (confirmations < BigInt(order.minConfirmations)) return result("PENDIENTE", "insufficient_confirmations", detail);
    const recipient = address(order.recipient);
    const payer = order.payer ? address(order.payer) : null;
    const amount = BigInt(order.amountAtomic);
    if (order.token) {
      const token = address(order.token);
      const topicAddress = topic => hash(topic) && /^0x0{24}[0-9a-f]{40}$/i.test(topic)
        ? "0x" + topic.slice(-40).toLowerCase() : null;
      const matches = (receipt.logs ?? []).filter(log =>
        !log.removed && address(log.address) === token &&
        hash(log.topics?.[0]) === transferTopic &&
        log.topics?.length === 3 && topicAddress(log.topics[1]) &&
        topicAddress(log.topics[2]) === recipient &&
        (!payer || topicAddress(log.topics[1]) === payer) &&
        hashPattern.test(log.data ?? "") && quantity(log.data) === amount);
      if (matches.length !== 1) return result(matches.length ? "INCONCLUSO" : "DISCREPANCIA",
        matches.length ? "ambiguous_transfers" : "transfer_not_found", detail);
      return result("COINCIDE", "exact_token_transfer", { ...detail, token, recipient, amountAtomic: amount.toString() });
    }
    const tx = await rpc("eth_getTransactionByHash", [order.txHash]);
    if (!tx || hash(tx.hash) !== hash(order.txHash) || hash(tx.blockHash) !== hash(receipt.blockHash)) {
      return result("INCONCLUSO", "transaction_unavailable_or_inconsistent", detail);
    }
    if (address(tx.to) !== recipient || (payer && address(tx.from) !== payer) || quantity(tx.value) !== amount) {
      return result("DISCREPANCIA", "native_transfer_mismatch", detail);
    }
    return result("COINCIDE", "exact_native_transfer", { ...detail, recipient, amountAtomic: amount.toString() });
  } catch {
    return result("INCONCLUSO", "rpc_or_data_error");
  }
}

export function createRpc(endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("RPC must use HTTPS or local HTTP");
  }
  const allowed = new Set(["eth_chainId", "eth_getTransactionReceipt", "eth_blockNumber", "eth_getBlockByNumber", "eth_getTransactionByHash"]);
  return async (method, params = []) => {
    if (!allowed.has(method)) throw new Error("RPC method not permitted");
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("RPC HTTP failure");
    const body = await response.json();
    if (body.error || !Object.hasOwn(body, "result")) throw new Error("RPC failure");
    return body.result;
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { readFile } = await import("node:fs/promises");
    if (!process.argv[2] || !process.env.AJOLOPESO_READONLY_RPC) throw new Error("Provide order JSON and AJOLOPESO_READONLY_RPC");
    const order = JSON.parse(await readFile(process.argv[2], "utf8"));
    const output = await review(order, createRpc(process.env.AJOLOPESO_READONLY_RPC));
    console.log(JSON.stringify(output, null, 2));
    if (output.status !== "COINCIDE") process.exitCode = 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
