#!/usr/bin/env node

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Read-only EVM payment receipt verifier. Never signs or broadcasts transactions. */

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;

export function parseUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error("Decimals must be an integer from 0 to 255.");
  if (typeof value !== "string" || !/^(0|[1-9]\d*)(\.\d+)?$/.test(value)) throw new Error("Amount must be a non-negative decimal string without exponent notation.");
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) throw new Error(`Amount has more than ${decimals} decimal places.`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}

export function parseArgs(argv) {
  const values = new Map();
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    if (!name.startsWith("--")) throw new Error(`Unexpected argument: ${name}`);
    if (values.has(name)) throw new Error(`Duplicate option: ${name}`);
    if (name === "--help") { values.set(name, "true"); continue; }
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${name}`);
    values.set(name, value);
  }
  if (values.has("--help")) return { help: true };
  const get = (key, required = true) => {
    const value = values.get(`--${key}`);
    if (required && !value) throw new Error(`Missing --${key}`);
    return value;
  };
  const asset = (get("asset", false) || "native").toLowerCase();
  if (!(["native", "token"].includes(asset))) throw new Error("--asset must be native or token.");
  const config = {
    rpcUrl: get("rpc"), txHash: get("tx"), chainId: parsePositiveInt(get("chain-id"), "chain-id"),
    recipient: get("recipient"), amount: get("amount"), asset,
    confirmations: parsePositiveInt(get("confirmations", false) || "1", "confirmations"),
  };
  if (!/^https?:\/\//i.test(config.rpcUrl)) throw new Error("--rpc must be an http(s) JSON-RPC URL.");
  if (!ADDRESS_RE.test(config.recipient)) throw new Error("--recipient must be a 20-byte EVM address.");
  if (!HASH_RE.test(config.txHash)) throw new Error("--tx must be a 32-byte transaction hash.");
  if (asset === "token") {
    config.tokenAddress = get("token");
    config.tokenDecimals = parsePositiveInt(get("decimals"), "decimals", true);
    if (!ADDRESS_RE.test(config.tokenAddress)) throw new Error("--token must be a 20-byte contract address.");
  } else {
    config.tokenAddress = null;
    config.tokenDecimals = 18;
  }
  config.expectedAmount = parseUnits(config.amount, config.tokenDecimals);
  if (config.expectedAmount <= 0n) throw new Error("--amount must be greater than zero.");
  return config;
}

function parsePositiveInt(value, field, allowZero = false) {
  if (!/^\d+$/.test(String(value))) throw new Error(`--${field} must be an integer.`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || (allowZero ? number < 0 : number < 1)) throw new Error(`--${field} is outside the supported range.`);
  return number;
}

function normalizeAddress(value) { return value.toLowerCase(); }
function normalizeHexQuantity(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw new Error(`RPC returned an invalid ${label}.`);
  return BigInt(value);
}
function asChecksumlessAddress(topic) {
  if (typeof topic !== "string" || !/^0x0{24}[0-9a-f]{40}$/i.test(topic)) return null;
  return `0x${topic.slice(-40)}`;
}

function formatUnits(value, decimals) {
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  const remainder = value % scale;
  if (remainder === 0n) return whole.toString();
  return `${whole}.${remainder.toString().padStart(decimals, "0").replace(/0+$/, "")}`;
}

export async function verifyPayment(config, fetchImpl = fetch) {
  if (config.expectedAmount <= 0n) throw new Error("Expected amount must be greater than zero.");
  let requestId = 0;
  const rpc = async (method, params) => {
    const response = await fetchImpl(config.rpcUrl, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`RPC HTTP error: ${response.status}.`);
    const payload = await response.json();
    if (payload.error) throw new Error(`RPC ${method} failed: ${payload.error.message || "unspecified error"}.`);
    if (!Object.hasOwn(payload, "result")) throw new Error(`RPC ${method} returned no result.`);
    return payload.result;
  };

  const actualChainId = normalizeHexQuantity(await rpc("eth_chainId", []), "chain ID");
  if (actualChainId !== BigInt(config.chainId)) return { status: "rejected", code: "chain_id_mismatch", expected: config.chainId, actual: Number(actualChainId) };

  const transaction = await rpc("eth_getTransactionByHash", [config.txHash]);
  if (!transaction) return { status: "rejected", code: "transaction_not_found" };
  if (transaction.hash?.toLowerCase() !== config.txHash.toLowerCase()) throw new Error("RPC transaction hash does not match the requested transaction.");
  const receipt = await rpc("eth_getTransactionReceipt", [config.txHash]);
  if (!receipt) return { status: "pending", code: "receipt_pending", transactionHash: config.txHash };
  if (receipt.transactionHash?.toLowerCase() !== config.txHash.toLowerCase()) throw new Error("RPC receipt hash does not match the requested transaction.");
  if (normalizeHexQuantity(receipt.status, "receipt status") !== 1n) return { status: "rejected", code: "transaction_failed", transactionHash: config.txHash };
  if (!HASH_RE.test(receipt.blockHash ?? "")) throw new Error("RPC receipt has no valid block hash.");

  const receiptBlock = normalizeHexQuantity(receipt.blockNumber, "receipt block");
  const latestBlock = normalizeHexQuantity(await rpc("eth_blockNumber", []), "latest block");
  if (latestBlock < receiptBlock) throw new Error("RPC latest block is behind the receipt block.");
  const canonical = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
  if (!canonical || canonical.hash?.toLowerCase() !== receipt.blockHash.toLowerCase()) {
    return { status: "rejected", code: "block_not_canonical", transactionHash: config.txHash };
  }
  const seenConfirmations = Number(latestBlock - receiptBlock + 1n);
  if (seenConfirmations < config.confirmations) {
    return { status: "pending", code: "confirmations_pending", transactionHash: config.txHash, seenConfirmations, requiredConfirmations: config.confirmations };
  }

  let received;
  let transferCount = 0;
  if (config.asset === "native") {
    if (!transaction.to || normalizeAddress(transaction.to) !== normalizeAddress(config.recipient)) {
      return { status: "rejected", code: "recipient_mismatch", expectedRecipient: config.recipient, actualRecipient: transaction.to || null };
    }
    if (!ADDRESS_RE.test(transaction.from ?? "") || /^0x0{40}$/i.test(transaction.from) ||
        normalizeAddress(transaction.from) === normalizeAddress(config.recipient)) {
      return { status: "rejected", code: "invalid_or_self_sender" };
    }
    received = normalizeHexQuantity(transaction.value, "native value");
  } else {
    // Bind the user-supplied display units to the token contract at the receipt block.
    // A missing or nonstandard response fails closed before any amount is accepted.
    const decimalsResult = await rpc("eth_call", [{ to: config.tokenAddress, data: "0x313ce567" }, receipt.blockNumber]);
    if (!HASH_RE.test(decimalsResult ?? "")) {
      return { status: "rejected", code: "token_decimals_unavailable", transactionHash: config.txHash };
    }
    const onChainDecimals = BigInt(decimalsResult);
    if (onChainDecimals > 255n || onChainDecimals !== BigInt(config.tokenDecimals)) {
      return { status: "rejected", code: "token_decimals_mismatch", transactionHash: config.txHash,
        expectedDecimals: config.tokenDecimals, actualDecimals: onChainDecimals.toString() };
    }
    received = 0n;
    for (const log of receipt.logs || []) {
      if (log.removed || log.transactionHash?.toLowerCase() !== config.txHash.toLowerCase() ||
          log.blockHash?.toLowerCase() !== receipt.blockHash.toLowerCase()) continue;
      if (normalizeAddress(log.address || "") !== normalizeAddress(config.tokenAddress)) continue;
      if (!Array.isArray(log.topics) || log.topics.length !== 3 || log.topics[0]?.toLowerCase() !== TRANSFER_TOPIC) continue;
      const logRecipient = asChecksumlessAddress(log.topics[2]);
      if (!logRecipient || normalizeAddress(logRecipient) !== normalizeAddress(config.recipient)) continue;
      const sender = asChecksumlessAddress(log.topics[1]);
      if (!sender || /^0x0{40}$/i.test(sender) || normalizeAddress(sender) === normalizeAddress(config.recipient) ||
          !HASH_RE.test(log.data ?? "")) continue;
      received += normalizeHexQuantity(log.data, "token transfer amount");
      transferCount++;
    }
    if (transferCount === 0) return { status: "rejected", code: "token_transfer_not_found", token: config.tokenAddress, recipient: config.recipient };
  }

  if (received !== config.expectedAmount) {
    return {
      status: "rejected", code: received < config.expectedAmount ? "underpaid" : "amount_mismatch",
      expectedAmount: config.amount, receivedAmount: formatUnits(received, config.tokenDecimals),
      token: config.tokenAddress, transferCount,
    };
  }
  return {
    status: "verified", code: "payment_matches", transactionHash: config.txHash,
    chainId: Number(actualChainId), asset: config.asset, token: config.tokenAddress,
    recipient: config.recipient, expectedAmount: config.amount,
    receivedAmount: formatUnits(received, config.tokenDecimals), transferCount,
    receiptBlock: receiptBlock.toString(), latestBlock: latestBlock.toString(),
    seenConfirmations, requiredConfirmations: config.confirmations,
    duplicateHashCheck: "not_performed; compare against your order register",
    independentRpcCheck: "not_performed; repeat with a second trusted RPC for high-value orders",
  };
}

const HELP = `Ajolopeso EVM Payment Verifier (read-only)\n\nNative asset:\n  node verify-evm-payment.mjs --rpc <https-json-rpc> --tx <0x-hash> --chain-id <id> --recipient <0x-address> --amount <decimal> [--confirmations <count>]\n\nERC-20 token:\n  node verify-evm-payment.mjs --rpc <https-json-rpc> --tx <0x-hash> --chain-id <id> --recipient <0x-address> --amount <decimal> --asset token --token <0x-contract> --decimals <n> [--confirmations <count>]\n\nThe tool reads chain ID, transaction, receipt, block height and (for tokens) Transfer logs. It never signs or broadcasts transactions. The RPC provider receives the transaction hash, chain reads, recipient and token addresses. Check the endpoint's privacy policy. A verified receipt does not check duplicate assignment, exchange rates, legal status, token authenticity, or finality policy beyond the confirmation count you supply. Exit codes: 0 verified, 2 pending/rejected, 1 input/RPC error.\n`;

async function main() {
  try {
    const config = parseArgs(process.argv.slice(2));
    if (config.help) { process.stdout.write(HELP); return 0; }
    const result = await verifyPayment(config);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.status === "verified" ? 0 : 2;
  } catch (error) {
    process.stderr.write(`${error.message}\nRun with --help for usage.\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main();
}
