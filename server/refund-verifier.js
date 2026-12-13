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
  const amount = BigInt(refund.amountAtomic);
  if (amount <= 0n) throw new Error("refund_amount_invalid");
  const chainId = quantity(await rpc(endpoints, "eth_chainId", [], fetchImpl), "chain_id");
  if (chainId !== BigInt(network.chainId)) throw new Error("refund_wrong_network");
  const txHash = transactionHash.toLowerCase();
  const [tx, receipt, headHex] = await Promise.all([
    rpc(endpoints, "eth_getTransactionByHash", [txHash], fetchImpl),
    rpc(endpoints, "eth_getTransactionReceipt", [txHash], fetchImpl),
    rpc(endpoints, "eth_blockNumber", [], fetchImpl),
  ]);
  if (!tx || !receipt) throw new Error("refund_transaction_not_found");
  if (String(tx.hash).toLowerCase() !== txHash || String(receipt.transactionHash).toLowerCase() !== txHash) throw new Error("refund_hash_mismatch");
  if (receipt.status !== "0x1") throw new Error("refund_transaction_failed");
  if (address(tx.to, "refund_token") !== token || quantity(tx.value, "native_value") !== 0n) throw new Error("refund_transaction_target_mismatch");
  const input = transferInput(tx.input);
  if (input.recipient !== recipient || input.amount !== amount) throw new Error("refund_call_mismatch");
  const sender = address(tx.from, "refund_sender");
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
  if (confirmations < minConfirmations) return { state: "pending", transactionHash: txHash, senderAddress: sender, blockNumber: blockNumber.toString(), confirmations, requiredConfirmations: minConfirmations };
  return { state: "confirmed", transactionHash: txHash, senderAddress: sender, blockNumber: blockNumber.toString(), confirmations, requiredConfirmations: minConfirmations };
}
