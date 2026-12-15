import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { EVM_TESTNETS } from "../sdk/evm-testnets.js";
import { getEvmPaymentNetwork, isTokenAllowedForNetwork } from "../sdk/evm-payment-networks.js";

const TRANSFER_SELECTOR = "0xa9059cbb";

function address(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw new Error(`${label}_invalid`);
  return value.toLowerCase();
}

function quantity(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw new Error(`${label}_invalid`);
  return BigInt(value);
}

function transferInput(input) {
  if (typeof input !== "string" || !/^0x[0-9a-f]{136}$/i.test(input) || input.slice(0, 10).toLowerCase() !== TRANSFER_SELECTOR) {
    throw new Error("refund_transfer_call_invalid");
  }
  return {
    recipient: `0x${input.slice(34, 74)}`.toLowerCase(),
    amount: BigInt(`0x${input.slice(74, 138)}`),
  };
}

async function rpc(endpoints, method, params, fetchImpl) {
  let lastError;
  for (const endpoint of endpoints) {
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!response.ok) throw new Error("rpc_http_error");
      const body = await response.json();
      if (body?.error || !Object.hasOwn(body || {}, "result")) throw new Error("rpc_response_error");
      return body.result;
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error("rpc_unavailable");
}

/** Verify a merchant-sent refund transfer; this function never signs or sends. */
export async function verifyMerchantRefund({
  rpcUrl,
  refund,
  transactionHash,
  minConfirmations = 2,
  fetchImpl = globalThis.fetch,
  networkRegistry = EVM_TESTNETS,
}) {
  const endpoints = Array.isArray(rpcUrl) ? rpcUrl : [rpcUrl];
  if (!endpoints.length || endpoints.some((endpoint) => typeof endpoint !== "string" || !/^https:\/\//i.test(endpoint))) throw new Error("rpc_configuration_invalid");
  if (typeof transactionHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(transactionHash)) throw new Error("refund_transaction_hash_invalid");
  if (!refund || refund.status !== "pending") throw new Error("refund_not_pending");
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1) throw new Error("confirmation_count_invalid");
  const network = getEvmPaymentNetwork(refund.chainId, networkRegistry);
  const token = address(refund.tokenAddress, "refund_token");
  if (!isTokenAllowedForNetwork(token, network)) throw new Error("refund_token_not_allowlisted");
  const recipient = address(refund.recipient, "refund_recipient");
  // The original order's recipient is the merchant wallet that received the
  // payment. An unrelated transfer to the payer must not close a refund.
  const expectedSender = address(refund.merchantPaymentAddress, "refund_merchant_payment_address");
  const amount = BigInt(refund.amountAtomic);
  if (amount <= 0n) throw new Error("refund_amount_invalid");
  const production = network.environment === "production";
  if (production && (endpoints.length < 2 || new Set(endpoints.map(endpoint => new URL(endpoint).origin)).size < 2)) {
    throw new Error("rpc_independent_endpoints_required");
  }
  const chainIds = production
    ? await Promise.all(endpoints.map(endpoint => rpc([endpoint], "eth_chainId", [], fetchImpl)))
    : [await rpc(endpoints, "eth_chainId", [], fetchImpl)];
  const chainId = quantity(chainIds[0], "chain_id");
  if (chainIds.some(value => quantity(value, "chain_id") !== chainId)) throw new Error("rpc_chain_disagreement");
  if (chainId !== BigInt(network.chainId)) throw new Error("refund_wrong_network");
  const txHash = transactionHash.toLowerCase();
  let tx, receipt, headHex, finalizedNumber, canonical;
  if (production) {
    const evidence = await Promise.all(endpoints.map(async endpoint => {
      const [tx, receipt, latest, finalized] = await Promise.all([
        rpc([endpoint], "eth_getTransactionByHash", [txHash], fetchImpl),
        rpc([endpoint], "eth_getTransactionReceipt", [txHash], fetchImpl),
        rpc([endpoint], "eth_getBlockByNumber", ["latest", false], fetchImpl),
        rpc([endpoint], "eth_getBlockByNumber", ["finalized", false], fetchImpl),
      ]);
      const canonical = receipt?.blockNumber
        ? await rpc([endpoint], "eth_getBlockByNumber", [receipt.blockNumber, false], fetchImpl) : null;
      return { tx, receipt, latest, finalized, canonical };
    }));
    const project = item => JSON.stringify([
      item.tx?.hash, item.tx?.blockHash, item.tx?.from, item.tx?.to, item.tx?.value, item.tx?.input,
      item.receipt?.transactionHash, item.receipt?.blockNumber, item.receipt?.blockHash, item.receipt?.status,
      (item.receipt?.logs || []).map(log => [log.address, log.topics, log.data]),
      item.canonical?.number, item.canonical?.hash,
    ]);
    if (evidence.slice(1).some(item => project(item) !== project(evidence[0]))) {
      return { state: "pending", transactionHash: txHash, finalityStatus: "rpc_disagreement" };
    }
    ({ tx, receipt, canonical } = evidence[0]);
    const heads = evidence.map(item => quantity(item.latest?.number, "rpc_latest_block"));
    const finalized = evidence.map(item => quantity(item.finalized?.number, "rpc_finalized_block"));
    headHex = `0x${heads.reduce((a, b) => a < b ? a : b).toString(16)}`;
    finalizedNumber = finalized.reduce((a, b) => a < b ? a : b);
  } else {
    [tx, receipt, headHex] = await Promise.all([
      rpc(endpoints, "eth_getTransactionByHash", [txHash], fetchImpl),
      rpc(endpoints, "eth_getTransactionReceipt", [txHash], fetchImpl),
      rpc(endpoints, "eth_blockNumber", [], fetchImpl),
    ]);
  }
  if (!tx || !receipt) throw new Error("refund_transaction_not_found");
  if (String(tx.hash).toLowerCase() !== txHash || String(receipt.transactionHash).toLowerCase() !== txHash) throw new Error("refund_hash_mismatch");
  if (receipt.status !== "0x1") throw new Error("refund_transaction_failed");
  if (address(tx.to, "refund_token") !== token || quantity(tx.value, "native_value") !== 0n) throw new Error("refund_transaction_target_mismatch");
  const input = transferInput(tx.input);
  if (input.recipient !== recipient || input.amount !== amount) throw new Error("refund_call_mismatch");
  const sender = address(tx.from, "refund_sender");
  if (sender !== expectedSender) throw new Error("refund_sender_mismatch");
  const matching = (receipt.logs || []).filter((log) => {
    if (address(log.address, "refund_log_contract") !== token) return false;
    const topics = log.topics || [];
    if (topics.length !== 3 || String(topics[0]).toLowerCase() !== TRANSFER_TOPIC) return false;
    const from = `0x${topics[1].slice(-40)}`.toLowerCase();
    const to = `0x${topics[2].slice(-40)}`.toLowerCase();
    return /^0x[0-9a-f]{64}$/i.test(topics[1]) && /^0x[0-9a-f]{64}$/i.test(topics[2])
      && from === sender && to === recipient && quantity(log.data, "refund_event_amount") === amount;
  });
  if (matching.length !== 1) throw new Error("refund_transfer_event_mismatch");
  const blockNumber = quantity(receipt.blockNumber, "refund_block_number");
  const head = quantity(headHex, "head_block_number");
  if (head < blockNumber) throw new Error("rpc_block_height_inconsistent");
  const confirmations = Number(head - blockNumber + 1n);
  if (production) {
    const blockHash = receipt.blockHash?.toLowerCase();
    const validHash = value => typeof value === "string" && /^0x[0-9a-f]{64}$/.test(value);
    if (!validHash(blockHash) || tx.blockHash?.toLowerCase() !== blockHash
      || canonical?.hash?.toLowerCase() !== blockHash || !canonical?.number
      || quantity(canonical.number, "rpc_canonical_block") !== blockNumber) {
      return { state: "pending", transactionHash: txHash, senderAddress: sender, blockNumber: blockNumber.toString(), confirmations, requiredConfirmations: minConfirmations, finalityStatus: "canonicality_pending" };
    }
    if (finalizedNumber < blockNumber) {
      return { state: "pending", transactionHash: txHash, senderAddress: sender, blockNumber: blockNumber.toString(), confirmations, requiredConfirmations: minConfirmations, finalityStatus: "awaiting_finality" };
    }
  }
  if (confirmations < minConfirmations) return { state: "pending", transactionHash: txHash, senderAddress: sender, blockNumber: blockNumber.toString(), confirmations, requiredConfirmations: minConfirmations };
  return { state: "confirmed", transactionHash: txHash, senderAddress: sender, blockNumber: blockNumber.toString(), confirmations, requiredConfirmations: minConfirmations, ...(production ? { finalityStatus: "finalized" } : {}) };
}
