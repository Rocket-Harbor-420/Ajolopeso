import { keccak256, recoverTypedDataAddress, stringToHex } from "viem";
import { decodePaymentIntentFromTransport } from "./payment-intent.js";

const ARBITRUM_SEPOLIA_CHAIN_ID = 421614;

function address(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new Error(`${label} must be a 20-byte EVM address.`);
  }
  return value.toLowerCase();
}

function uint(value, label, bits = 256) {
  let parsed;
  try {
    if (typeof value === "number" && !Number.isSafeInteger(value)) throw new Error();
    parsed = BigInt(value);
  } catch {
    throw new Error(`${label} must be an integer.`);
  }
  if (parsed < 0n || parsed >= (1n << BigInt(bits))) throw new Error(`${label} is outside uint${bits}.`);
  return parsed;
}

function hash32(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${label} must be bytes32.`);
  }
  return value.toLowerCase();
}

/**
 * Verify an offline signed intent against a trusted, server-side order.
 * `loadOrder` must read the merchant's authoritative order record.
 * `claimIntentNonce` must atomically reserve an intent for that order and
 * reject any nonce already claimed by a different packet/order. It may treat
 * a retry with the same `intentDigest` and order as idempotent.
 * This verifies authorization only. It does not prove funds or settle payment.
 */
export async function verifyOfflinePaymentIntent({
  payload,
  orderId,
  loadOrder,
  claimIntentNonce,
  now = Math.floor(Date.now() / 1000),
}) {
  if (typeof orderId !== "string" || orderId.length === 0) throw new Error("A server-created order ID is required.");
  if (typeof loadOrder !== "function" || typeof claimIntentNonce !== "function") {
    throw new Error("Provide trusted order lookup and atomic intent-nonce storage.");
  }
  if (!Number.isSafeInteger(now) || now < 0) throw new Error("Current time must be a Unix timestamp in seconds.");

  const decoded = decodePaymentIntentFromTransport(payload, { now });
  const order = await loadOrder(orderId);
  if (!order || order.id !== orderId) throw new Error("Order was not found.");
  if (order.status !== "pending") throw new Error("Order is not pending payment.");

  const chainId = uint(order.chainId, "Order chain ID");
  if (chainId !== BigInt(ARBITRUM_SEPOLIA_CHAIN_ID)) throw new Error("This verifier currently supports Arbitrum Sepolia only.");
  const token = address(order.tokenAddress, "Order token");
  const recipient = address(order.recipient, "Order recipient");
  const amount = uint(order.amountAtomic, "Order amount");
  const orderNonce = uint(order.orderNonce, "Order nonce");
  const orderHash = hash32(order.orderHash, "Order hash");
  const message = decoded.typedData.message;
  const expiry = uint(message.expiresAt, "Intent expiry", 64);

  if (amount === 0n) throw new Error("Order amount must be positive.");
  if (address(decoded.token, "Intent token") !== token) throw new Error("Intent token does not match the order.");
  if (address(message.recipient, "Intent recipient") !== recipient) throw new Error("Intent recipient does not match the order.");
  if (uint(message.amount, "Intent amount") !== amount) throw new Error("Intent amount does not match the order.");
  if (uint(message.orderNonce, "Intent order nonce") !== orderNonce) throw new Error("Intent nonce does not match the order.");
  if (hash32(message.orderHash, "Intent order hash") !== orderHash) throw new Error("Intent order hash does not match the order.");

  if (order.expiresAt === undefined || order.expiresAt === null) throw new Error("Trusted order expiry is required.");
  const orderExpiry = uint(order.expiresAt, "Order expiry", 64);
  if (orderExpiry <= BigInt(now)) throw new Error("Order has expired.");
  if (expiry > orderExpiry) throw new Error("Intent expires after its order.");

  const payer = address(message.payer, "Intent payer");
  if (order.payer && payer !== address(order.payer, "Order payer")) throw new Error("Intent signer does not match the expected payer.");

  const recovered = address(await recoverTypedDataAddress({
    domain: decoded.typedData.domain,
    types: decoded.typedData.types,
    primaryType: decoded.typedData.primaryType,
    message,
    signature: decoded.signature,
  }), "Recovered signer");
  if (recovered !== payer) throw new Error("EIP-712 signer does not match the intent payer.");

  const claimed = await claimIntentNonce({
    orderId,
    token,
    payer,
    orderNonce: orderNonce.toString(),
    orderHash,
    expiresAt: expiry.toString(),
    intentDigest: keccak256(stringToHex(payload)),
  });
  if (claimed !== true) throw new Error("Intent nonce has already been claimed.");

  return {
    state: "pending",
    signatureVerified: true,
    paymentSettled: false,
    orderId,
    chainId: ARBITRUM_SEPOLIA_CHAIN_ID,
    token,
    payer,
    recipient,
    amountAtomic: amount.toString(),
    orderNonce: orderNonce.toString(),
    orderHash,
    expiresAt: expiry.toString(),
  };
}

export { ARBITRUM_SEPOLIA_CHAIN_ID };
