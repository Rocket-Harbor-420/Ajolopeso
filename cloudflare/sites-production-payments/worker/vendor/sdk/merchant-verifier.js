const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TRANSFER_SELECTOR = "0xa9059cbb";
const ARBITRUM_SEPOLIA_CHAIN_ID = 421614n;
import { EVM_TESTNETS } from "./evm-testnets.js";
import { EVM_PRODUCTION_NETWORKS, getEvmPaymentNetwork, isTokenAllowedForNetwork } from "./evm-payment-networks.js";
import { requestReadOnlyRpc } from "./read-only-rpc.js";
import { verifyMessage } from "viem";
import { paymentAuthorizationMessage } from "./payment-authorization.js";
import { assertArcUsdcSystemPayment } from "./arc-usdc-inspector.js";

function normalizeAddress(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`${label} must be a 20-byte EVM address.`);
  }
  return value.toLowerCase();
}

function parseQuantity(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) {
    throw new Error(`${label} is not a valid JSON-RPC quantity.`);
  }
  return BigInt(value);
}

function decodeTransferInput(input) {
  if (typeof input !== "string" || !/^0x[0-9a-f]{136}$/i.test(input)) {
    throw new Error("The transaction is not a standard ERC-20 transfer call.");
  }
  if (input.slice(0, 10).toLowerCase() !== TRANSFER_SELECTOR) {
    throw new Error("The transaction does not call transfer(address,uint256).");
  }
  return {
    recipient: `0x${input.slice(34, 74)}`.toLowerCase(),
    amountAtomic: BigInt(`0x${input.slice(74, 138)}`),
  };
}

function decodeTopicAddress(topic, label) {
  if (typeof topic !== "string" || !/^0x[0-9a-f]{64}$/i.test(topic)) {
    throw new Error(`${label} is not a 32-byte ABI topic.`);
  }
  return `0x${topic.slice(-40)}`.toLowerCase();
}

function decodeEventAmount(data) {
  if (typeof data !== "string" || !/^0x[0-9a-f]{64}$/i.test(data)) {
    throw new Error("The Transfer event amount is not a 32-byte uint256.");
  }
  return BigInt(data);
}

async function rpc(rpcUrl, method, params, fetchImpl) {
  const endpoints = Array.isArray(rpcUrl) ? rpcUrl : [rpcUrl];
  let lastError;
  for (const endpoint of endpoints) {
    try {
      return await requestReadOnlyRpc(endpoint, method, params, fetchImpl);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error(`No RPC endpoint is configured for ${method}.`);
}

/**
 * Verify a submitted AJOP transfer for a server-created order.
 * `loadOrder` must return trusted server-side order data. `claimTxHash` must
 * atomically reject any transaction hash already assigned to another order.
 * This function never signs transactions or accepts secrets.
 */
export async function verifyAjopPayment({
  rpcUrl,
  orderId,
  transactionHash,
  payerAuthorization,
  loadOrder,
  claimTxHash,
  minConfirmations = 2,
  fetchImpl = globalThis.fetch,
  networkRegistry = EVM_TESTNETS,
}) {
  const rpcEndpoints = Array.isArray(rpcUrl) ? rpcUrl : [rpcUrl];
  if (rpcEndpoints.length === 0 || rpcEndpoints.some((endpoint) => typeof endpoint !== "string" || !/^https:\/\//i.test(endpoint))) {
    throw new Error("Configure one or more HTTPS JSON-RPC URLs for the order's enabled payment network.");
  }
  let rpcOrigins;
  try {
    rpcOrigins = rpcEndpoints.map(endpoint => new URL(endpoint).origin);
  } catch {
    throw new Error("Each JSON-RPC endpoint must be a valid HTTPS URL.");
  }
  if (typeof orderId !== "string" || orderId.length === 0) throw new Error("A server-created order ID is required.");
  if (typeof transactionHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(transactionHash)) {
    throw new Error("Transaction hash must be 32 bytes.");
  }
  if (typeof loadOrder !== "function" || typeof claimTxHash !== "function") {
    throw new Error("Provide server-side order lookup and atomic transaction-hash storage.");
  }
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1) {
    throw new Error("minConfirmations must be a positive integer.");
  }
  if (typeof fetchImpl !== "function") throw new Error("A fetch implementation is required.");

  const order = await loadOrder(orderId);
  if (!order || order.id !== orderId) throw new Error("Order was not found.");
  const network = getEvmPaymentNetwork(order.chainId, networkRegistry);
  const production = network.environment === "production";
  if (order.status !== "pending" && !(production && order.status === "expired")) throw new Error("Order is not pending payment.");
  const expiryMs = order.expiresAt ? Date.parse(order.expiresAt) : NaN;
  if (order.expiresAt && !Number.isFinite(expiryMs)) throw new Error("Order expiry is invalid.");
  if (production && !Number.isFinite(expiryMs)) throw new Error("production_order_expiry_required");
  const matchingSubmittedHash = typeof order.submittedTransactionHash === "string"
    && order.submittedTransactionHash.toLowerCase() === transactionHash.toLowerCase();
  if (!production && Date.now() > expiryMs && !matchingSubmittedHash) throw new Error("Order has expired.");
  const expectedChainId = BigInt(network.chainId);
  const token = normalizeAddress(order.tokenAddress, "Order token");
  if (!isTokenAllowedForNetwork(token, network)) throw new Error("Order token is not allowlisted for this payment network.");
  const recipient = normalizeAddress(order.recipient, "Order recipient");
  if (production && recipient === `0x${"0".repeat(40)}`) throw new Error("production_recipient_zero_address");
  if (typeof order.amountAtomic !== "string" || !/^(0|[1-9][0-9]*)$/.test(order.amountAtomic)) {
    throw new Error("Order amountAtomic must be a decimal integer string.");
  }
  const amountAtomic = BigInt(order.amountAtomic);
  if (amountAtomic <= 0n) throw new Error("Order amount must be positive.");
  const expectedPayer = order.expectedPayer || order.payer ? normalizeAddress(order.expectedPayer || order.payer, "Order payer") : null;

  if (production && (rpcEndpoints.length < 2 || new Set(rpcOrigins).size < 2)) {
    throw new Error("Production payment verification requires at least two RPC endpoints on distinct HTTPS origins.");
  }
  if (production && (typeof payerAuthorization !== "string" || !/^0x[0-9a-f]{130}$/i.test(payerAuthorization))) {
    throw new Error("production_payer_authorization_required");
  }
  const authorizationMessage = production ? paymentAuthorizationMessage(order, transactionHash) : null;
  const chainIdValues = production
    ? await Promise.all(rpcEndpoints.map(endpoint => rpc(endpoint, "eth_chainId", [], fetchImpl)))
    : [await rpc(rpcUrl, "eth_chainId", [], fetchImpl)];
  const chainId = parseQuantity(chainIdValues[0], "Chain ID");
  if (chainId !== expectedChainId) throw new Error(`RPC endpoint is not connected to ${network.name}.`);
  if (chainIdValues.some(value => parseQuantity(value, "Chain ID") !== chainId)) {
    throw new Error("Production RPC providers disagree on chain ID.");
  }

  const txHash = transactionHash.toLowerCase();
  let tx;
  let receipt;
  let headValue;
  let productionEvidenceByProvider;
  let productionFinalizedNumber;
  if (production) {
    productionEvidenceByProvider = await Promise.all(rpcEndpoints.map(async endpoint => {
      const [providerTx, providerReceipt, latest, finalizedBlock] = await Promise.all([
        rpc(endpoint, "eth_getTransactionByHash", [txHash], fetchImpl),
        rpc(endpoint, "eth_getTransactionReceipt", [txHash], fetchImpl),
        rpc(endpoint, "eth_getBlockByNumber", ["latest", false], fetchImpl),
        rpc(endpoint, "eth_getBlockByNumber", ["finalized", false], fetchImpl),
      ]);
      const blockNumber = providerReceipt?.blockNumber;
      const canonical = typeof blockNumber === "string"
        ? await rpc(endpoint, "eth_getBlockByNumber", [blockNumber, false], fetchImpl)
        : null;
      return { tx: providerTx, receipt: providerReceipt, latest, canonical, finalized: finalizedBlock };
    }));
    // Even a pending result can reserve a hash in the order store. Authenticate
    // the sender before returning any pending result on provider disagreement.
    const firstTx = productionEvidenceByProvider[0].tx;
    if (firstTx && String(firstTx.hash).toLowerCase() === txHash) {
      let authorized = false;
      try { authorized = await verifyMessage({ address: normalizeAddress(firstTx.from, "Transaction payer"), message: authorizationMessage, signature: payerAuthorization }); }
      catch { /* malformed signature or sender */ }
      if (!authorized) throw new Error("production_payer_authorization_invalid");
    } else {
      throw new Error(`Transaction is not yet available on ${network.name}.`);
    }
    const project = evidence => ({
      tx: [evidence.tx?.hash, evidence.tx?.blockHash, evidence.tx?.from, evidence.tx?.to, evidence.tx?.value, evidence.tx?.input],
      receipt: [evidence.receipt?.transactionHash, evidence.receipt?.blockNumber, evidence.receipt?.blockHash, evidence.receipt?.status,
        (evidence.receipt?.logs || []).map(log => [log.address, log.topics, log.data])],
      canonical: [evidence.canonical?.number, evidence.canonical?.hash, evidence.canonical?.timestamp],
    });
    const reference = JSON.stringify(project(productionEvidenceByProvider[0]));
    if (productionEvidenceByProvider.slice(1).some(evidence => JSON.stringify(project(evidence)) !== reference)) {
      return { state: "pending", orderId, transactionHash: txHash, finalityStatus: "rpc_disagreement" };
    }
    ({ tx, receipt } = productionEvidenceByProvider[0]);
    const latestHeights = productionEvidenceByProvider.map(evidence => parseQuantity(evidence.latest?.number, "Latest block number"));
    const finalizedHeights = productionEvidenceByProvider.map(evidence => parseQuantity(evidence.finalized?.number, "Finalized block number"));
    headValue = { number: `0x${latestHeights.reduce((minimum, value) => value < minimum ? value : minimum).toString(16)}` };
    productionFinalizedNumber = finalizedHeights.reduce((minimum, value) => value < minimum ? value : minimum);
  } else {
    [tx, receipt, headValue] = await Promise.all([
      rpc(rpcUrl, "eth_getTransactionByHash", [txHash], fetchImpl),
      rpc(rpcUrl, "eth_getTransactionReceipt", [txHash], fetchImpl),
      rpc(rpcUrl, "eth_blockNumber", [], fetchImpl),
    ]);
  }
  if (!tx || !receipt) throw new Error(`Transaction is not yet available on ${network.name}.`);
  if (String(tx.hash).toLowerCase() !== txHash || String(receipt.transactionHash).toLowerCase() !== txHash) {
    throw new Error("RPC response transaction hashes do not match the requested hash.");
  }
  if (receipt.status !== "0x1") throw new Error("Transaction did not succeed.");
  if (normalizeAddress(tx.to, "Transaction token") !== token) throw new Error("Transaction called a different token contract.");
  if (parseQuantity(tx.value, "Native value") !== 0n) throw new Error("Expected a token transfer with zero native value.");

  const input = decodeTransferInput(tx.input);
  if (input.recipient !== recipient || input.amountAtomic !== amountAtomic) {
    throw new Error("Transaction calldata does not match the order recipient and amount.");
  }

  const payer = normalizeAddress(tx.from, "Transaction payer");
  if (production && payer === recipient) throw new Error("production_self_payment_not_allowed");
  if (expectedPayer && payer !== expectedPayer) throw new Error("Transaction sender does not match the order payer.");

  const matchingTransfers = (receipt.logs || []).filter((log) => {
    if (normalizeAddress(log.address, "Log contract") !== token) return false;
    const topics = log.topics || [];
    if (topics.length !== 3 || String(topics[0]).toLowerCase() !== TRANSFER_TOPIC) return false;
    return decodeTopicAddress(topics[1], "Transfer sender") === payer
      && decodeTopicAddress(topics[2], "Transfer recipient") === recipient
      && decodeEventAmount(log.data) === amountAtomic;
  });
  if (matchingTransfers.length !== 1) throw new Error("Receipt does not contain exactly one matching ERC-20 Transfer event.");
  if (production && chainId === 5042n) {
    assertArcUsdcSystemPayment(receipt.logs, txHash, { payer, recipient, amountAtomic6: amountAtomic });
  }

  const blockNumber = parseQuantity(receipt.blockNumber, "Receipt block number");
  const head = parseQuantity(production ? headValue?.number : headValue, "Current block number");
  if (head < blockNumber) throw new Error("RPC returned an inconsistent block height.");
  const confirmations = Number(head - blockNumber + 1n);

  let productionFinalityStatus;
  if (production) {
    const { canonical: canonicalBlock, finalized: finalizedBlock } = productionEvidenceByProvider[0];
    const canonicalHash = typeof canonicalBlock?.hash === "string" ? canonicalBlock.hash.toLowerCase() : "";
    const receiptHash = typeof receipt.blockHash === "string" ? receipt.blockHash.toLowerCase() : "";
    const txBlockHash = typeof tx.blockHash === "string" ? tx.blockHash.toLowerCase() : "";
    const validHash = (value) => /^0x[0-9a-f]{64}$/.test(value);
    if (!validHash(canonicalHash) || !validHash(receiptHash) || !validHash(txBlockHash)
      || canonicalHash !== receiptHash || txBlockHash !== receiptHash
      || parseQuantity(canonicalBlock.number, "Canonical block number") !== blockNumber) {
      return { state: "pending", orderId, transactionHash: txHash, confirmations, requiredConfirmations: minConfirmations, finalityStatus: "canonicality_pending" };
    }
    const createdAt = Date.parse(order.createdAt);
    if (!Number.isFinite(createdAt)) throw new Error("production_order_creation_time_required");
    const blockTime = parseQuantity(canonicalBlock.timestamp, "Canonical block timestamp");
    if (blockTime < BigInt(Math.floor(createdAt / 1000))) {
      throw new Error("Transaction predates the order.");
    }
    if (blockTime * 1000n > BigInt(expiryMs)) throw new Error("Transaction was included after order expiry.");
    const finalizedNumber = productionFinalizedNumber ?? parseQuantity(finalizedBlock?.number, "Finalized block number");
    productionFinalityStatus = finalizedNumber >= blockNumber ? "finalized" : "awaiting_finality";
  }

  if (confirmations < minConfirmations) {
    return { state: "pending", orderId, transactionHash: txHash, confirmations, requiredConfirmations: minConfirmations, ...(production ? { finalityStatus: "confirmations_pending" } : {}) };
  }
  if (productionFinalityStatus !== undefined && productionFinalityStatus !== "finalized") {
    return { state: "pending", orderId, transactionHash: txHash, confirmations, requiredConfirmations: minConfirmations, finalityStatus: productionFinalityStatus };
  }

  const claimed = await claimTxHash({ transactionHash: txHash, orderId, blockNumber: blockNumber.toString(), payer,
    ...(production ? { allowExpired: true } : {}) });
  if (claimed !== true) {
    const error = new Error("Transaction hash has already been assigned to an order.");
    error.code = "transaction_already_claimed";
    throw error;
  }

  return {
    state: "confirmed",
    orderId,
    transactionHash: txHash,
    chainId: Number(chainId),
    networkName: network.name,
    token,
    payer,
    recipient,
    amountAtomic: amountAtomic.toString(),
    blockNumber: blockNumber.toString(),
    confirmations,
    ...(production ? { finalityStatus: "finalized" } : {}),
  };
}

/**
 * Verify a production merchant transfer using the explicitly allowlisted
 * Base Mainnet/native USDC network. This verifies a receipt only; the caller
 * still needs trusted server-side orders and an atomic transaction claim.
 * Production payment acceptance must remain separately disabled until the
 * merchant service's deployment and operational gates are satisfied.
 */
export async function verifyAjopBaseUsdcPayment(options) {
  return verifyAjopPayment({
    ...options,
    networkRegistry: EVM_PRODUCTION_NETWORKS,
  });
}

export { ARBITRUM_SEPOLIA_CHAIN_ID, TRANSFER_TOPIC };
