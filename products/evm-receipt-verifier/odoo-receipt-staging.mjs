#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs, verifyPayment } from "./verify-evm-payment.mjs";

const hashPattern = /^0x[0-9a-f]{64}$/i;
const orderPattern = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const keyFor = (chain, hash) => `${chain}:${hash.toLowerCase()}`;
function receiptKey(chain, hash) {
  if (!Number.isSafeInteger(chain) || chain <= 0 || !hashPattern.test(hash ?? "")) throw Error("invalid_receipt_key");
  return keyFor(chain, hash);
}
function csvCell(value) {
  const text = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(text)) throw Error("unsafe_csv_cell");
  return '"' + text.replaceAll('"', '""') + '"';
}

// Produces a review-only import file. No Odoo calls, signing, or ledger mutations.
export async function stageReceipts(orders, registry, rpcUrl, fetchImpl = fetch) {
  if (!Array.isArray(orders) || !orders.length || orders.length > 500 || !Array.isArray(registry)) {
    throw Error("invalid_orders_or_registry");
  }
  if (typeof rpcUrl !== "string" || !/^https?:\/\//i.test(rpcUrl)) throw Error("rpc_required");
  const seen = new Set(), orderIds = new Set();
  for (const entry of registry) seen.add(receiptKey(entry.chainId, entry.transactionHash));
  const configs = orders.map(order => {
    if (!order || typeof order.orderId !== "string" || !orderPattern.test(order.orderId) || orderIds.has(order.orderId)) throw Error("invalid_or_duplicate_order");
    orderIds.add(order.orderId);
    const key = receiptKey(order.chainId, order.transactionHash);
    if (seen.has(key)) throw Error("duplicate_receipt");
    seen.add(key);
    const args = ["--rpc", rpcUrl, "--tx", order.transactionHash, "--chain-id", String(order.chainId),
      "--recipient", order.recipient, "--amount", order.amount, "--confirmations", String(order.confirmations),
      "--asset", order.asset];
    if (order.asset === "token") args.push("--token", order.token, "--decimals", String(order.decimals));
    if (!["native", "token"].includes(order.asset)) throw Error("invalid_asset");
    return { order, key, config: parseArgs(args) };
  });
  const rows = [];
  for (const { order, key, config } of configs) {
    let result;
    try { result = await verifyPayment(config, fetchImpl); }
    catch { throw Error(`verification_failed:${order.orderId}`); }
    if (result.status !== "verified") throw Error(`receipt_${result.status}:${order.orderId}:${result.code}`);
    const externalId = `__import__.ajolopeso_evm_${order.chainId}_${order.transactionHash.slice(2).toLowerCase()}`;
    rows.push([externalId, order.orderId, order.chainId, order.transactionHash.toLowerCase(), result.asset,
      result.token ?? "", result.recipient, result.receivedAmount, result.receiptBlock, result.seenConfirmations]);
  }
  const header = ["External ID", "Order reference", "Chain ID", "Transaction hash", "Asset type",
    "Token contract", "Recipient", "Amount in asset units", "Receipt block", "Confirmations"];
  return [header, ...rows].map(row => row.map(csvCell).join(",")).join("\n") + "\n";
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [ordersPath, registryPath] = process.argv.slice(2);
  if (!ordersPath || !registryPath) {
    console.error("Usage: AJO_RPC_URL=<read-only RPC> node odoo-receipt-staging.mjs orders.json registry.json");
    process.exitCode = 1;
  } else {
    try {
      const orders = JSON.parse(readFileSync(ordersPath, "utf8"));
      const registry = JSON.parse(readFileSync(registryPath, "utf8"));
      const csv = await stageReceipts(orders, registry, process.env.AJO_RPC_URL);
      process.stdout.write(csv);
    } catch (error) {
      // Avoid echoing RPC URLs or arbitrary input in logs.
      const safe = /^(invalid_orders_or_registry|rpc_required|invalid_receipt_key|invalid_or_duplicate_order|duplicate_receipt|invalid_asset|unsafe_csv_cell|verification_failed:[A-Za-z0-9_.:/-]+|receipt_(pending|rejected):[A-Za-z0-9_.:/-]+:[a-z_]+)$/.test(error.message);
      console.error(safe ? error.message : "invalid_input_or_verification_error");
      process.exitCode = 1;
    }
  }
}
