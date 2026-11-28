const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TRANSFER_SELECTOR = "0xa9059cbb";
const ARBITRUM_SEPOLIA_CHAIN_ID = 421614n;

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
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`RPC request failed with HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload?.error) throw new Error(`RPC ${method} failed: ${payload.error.message || "unknown error"}.`);
  if (!("result" in (payload || {}))) throw new Error(`RPC ${method} returned no result.`);
  return payload.result;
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
  loadOrder,
  claimTxHash,
  minConfirmations = 2,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof rpcUrl !== "string" || !/^https:\/\//i.test(rpcUrl)) {
    throw new Error("Configure an HTTPS Arbitrum Sepolia JSON-RPC URL.");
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
  if (order.status !== "pending") throw new Error("Order is not pending payment.");
  if (order.expiresAt) {
    const expiryMs = Date.parse(order.expiresAt);
    if (!Number.isFinite(expiryMs)) throw new Error("Order expiry is invalid.");
    if (Date.now() > expiryMs) throw new Error("Order has expired.");
  }

  const expectedChainId = BigInt(order.chainId);
  if (expectedChainId !== ARBITRUM_SEPOLIA_CHAIN_ID) throw new Error("This verifier currently supports Arbitrum Sepolia only.");
  const token = normalizeAddress(order.tokenAddress, "Order token");
  const recipient = normalizeAddress(order.recipient, "Order recipient");
  if (typeof order.amountAtomic !== "string" || !/^(0|[1-9][0-9]*)$/.test(order.amountAtomic)) {
    throw new Error("Order amountAtomic must be a decimal integer string.");
  }
  const amountAtomic = BigInt(order.amountAtomic);
  if (amountAtomic <= 0n) throw new Error("Order amount must be positive.");
  const expectedPayer = order.payer ? normalizeAddress(order.payer, "Order payer") : null;

  const chainId = parseQuantity(await rpc(rpcUrl, "eth_chainId", [], fetchImpl), "Chain ID");
  if (chainId !== expectedChainId) throw new Error("RPC endpoint is not connected to Arbitrum Sepolia.");

  const txHash = transactionHash.toLowerCase();
  const [tx, receipt, headHex] = await Promise.all([
    rpc(rpcUrl, "eth_getTransactionByHash", [txHash], fetchImpl),
    rpc(rpcUrl, "eth_getTransactionReceipt", [txHash], fetchImpl),
    rpc(rpcUrl, "eth_blockNumber", [], fetchImpl),
  ]);
  if (!tx || !receipt) throw new Error("Transaction is not yet available on Arbitrum Sepolia.");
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

  const blockNumber = parseQuantity(receipt.blockNumber, "Receipt block number");
  const head = parseQuantity(headHex, "Current block number");
  if (head < blockNumber) throw new Error("RPC returned an inconsistent block height.");
  const confirmations = Number(head - blockNumber + 1n);
  if (confirmations < minConfirmations) {
    return { state: "pending", orderId, transactionHash: txHash, confirmations, requiredConfirmations: minConfirmations };
  }

  const claimed = await claimTxHash({ transactionHash: txHash, orderId, blockNumber: blockNumber.toString() });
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
    token,
    payer,
    recipient,
    amountAtomic: amountAtomic.toString(),
    blockNumber: blockNumber.toString(),
    confirmations,
  };
}

export { ARBITRUM_SEPOLIA_CHAIN_ID, TRANSFER_TOPIC };
