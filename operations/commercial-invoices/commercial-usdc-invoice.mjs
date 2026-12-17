import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

export const RECIPIENT = "0x556cA364EA9512fca9E501349630EfF15f16B9a9";
export const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const PROVIDERS = ["https://base.nodely.dev", "https://base-rpc.publicnode.com"];
const HASH = /^0x[0-9a-f]{64}$/i;
const quantity = (value) => {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw new Error("invalid_rpc_quantity");
  return BigInt(value);
};
export function parseUnits(value, decimals) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,14})(\.[0-9]+)?$/.test(value) ||
      !Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error("invalid_amount");
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) throw new Error("invalid_amount_precision");
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}
const textField = (value, name) => {
  if (typeof value !== "string" || !value.trim() || value.length > 300) throw new Error("invalid_" + name);
  return value.trim();
};

export function prepareInvoice(input, now = Date.now()) {
  const id = textField(input.id, "id");
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error("invalid_id");
  const subtotal = parseUnits(input.subtotalMxn, 2);
  const tax = parseUnits(input.taxMxn, 2);
  const amount = parseUnits(input.usdcAmount, 6);
  const expiry = Date.parse(input.quoteValidUntil);
  if (subtotal <= 0n || amount <= 0n || !Number.isFinite(expiry) || expiry <= now) throw new Error("invalid_quote");
  return {
    id, customerRef: textField(input.customerRef, "customer_ref"),
    acceptanceRef: textField(input.acceptanceRef, "acceptance_ref"),
    quoteRef: textField(input.quoteRef, "quote_ref"),
    issuedAt: new Date(now).toISOString(), quoteValidUntil: new Date(expiry).toISOString(),
    subtotalMxn: input.subtotalMxn, taxMxn: input.taxMxn,
    totalMxnCents: (subtotal + tax).toString(), usdcAmount: input.usdcAmount,
    usdcAtomic: amount.toString(), chainId: 8453, token: USDC, recipient: RECIPIENT,
    paymentUri: `ethereum:${USDC}@8453/transfer?address=${RECIPIENT}&uint256=${amount}`,
  };
}

async function rpc(url, method, params, fetchImpl) {
  const response = await fetchImpl(url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("rpc_http_error");
  const body = await response.json();
  if (body.error || !Object.hasOwn(body, "result")) throw new Error("rpc_error");
  return body.result;
}

export async function verifyInvoiceReceipt(invoice, txHash, fetchImpl = fetch, providers = PROVIDERS) {
  if (!HASH.test(txHash) || providers.length !== 2 ||
      new URL(providers[0]).origin === new URL(providers[1]).origin) throw new Error("invalid_verification_input");
  const results = await Promise.all(providers.map(async (url) => {
    const [chain, head, receipt] = await Promise.all([
      rpc(url, "eth_chainId", [], fetchImpl),
      rpc(url, "eth_getBlockByNumber", ["finalized", false], fetchImpl),
      rpc(url, "eth_getTransactionReceipt", [txHash], fetchImpl),
    ]);
    if (quantity(chain) !== 8453n || !head?.number || !receipt ||
        receipt.status !== "0x1" || receipt.transactionHash?.toLowerCase() !== txHash.toLowerCase()) {
      throw new Error("receipt_unavailable_or_failed");
    }
    const blockNumber = quantity(receipt.blockNumber);
    if (blockNumber > quantity(head.number) || !HASH.test(receipt.blockHash ?? "")) throw new Error("not_finalized");
    const block = await rpc(url, "eth_getBlockByNumber", [receipt.blockNumber, false], fetchImpl);
    if (block?.hash?.toLowerCase() !== receipt.blockHash.toLowerCase()) throw new Error("noncanonical_block");
    const blockTime = quantity(block.timestamp);
    if (blockTime < BigInt(Math.floor(Date.parse(invoice.issuedAt) / 1000)) ||
        blockTime > BigInt(Math.floor(Date.parse(invoice.quoteValidUntil) / 1000))) {
      throw new Error("payment_outside_quote_window");
    }
    const topicRecipient = "0x" + "0".repeat(24) + RECIPIENT.slice(2).toLowerCase();
    const matches = (receipt.logs ?? []).filter((log) =>
      !log.removed && log.address?.toLowerCase() === USDC &&
      log.topics?.length === 3 && log.topics[0]?.toLowerCase() === TRANSFER &&
      /^0x0{24}[0-9a-f]{40}$/i.test(log.topics[1] ?? "") &&
      !["0x" + "0".repeat(64), topicRecipient].includes(log.topics[1].toLowerCase()) &&
      log.topics[2]?.toLowerCase() === topicRecipient &&
      HASH.test(log.data ?? "") && quantity(log.data) === BigInt(invoice.usdcAtomic));
    if (matches.length !== 1) throw new Error("no_unique_exact_transfer");
    const log = matches[0];
    return {
      txHash: txHash.toLowerCase(), logIndex: quantity(log.logIndex).toString(),
      block: blockNumber.toString(), blockHash: receipt.blockHash.toLowerCase(), blockTime: blockTime.toString(),
      payer: "0x" + log.topics[1].slice(-40).toLowerCase(),
      amountAtomic: invoice.usdcAtomic, recipient: RECIPIENT, token: USDC, chainId: 8453,
    };
  }));
  if (JSON.stringify(results[0]) !== JSON.stringify(results[1])) throw new Error("providers_disagree");
  return { ...results[0], verifiedAt: new Date().toISOString(), providers };
}

export class InvoiceStore {
  #db;
  constructor(filename) {
    if (!path.isAbsolute(filename)) throw new Error("database_path_must_be_absolute");
    this.#db = new DatabaseSync(filename);
    this.#db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY, record TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS receipts (
        invoice_id TEXT PRIMARY KEY REFERENCES invoices(id),
        tx_hash TEXT NOT NULL, log_index TEXT NOT NULL, proof TEXT NOT NULL,
        external_ref TEXT, settled_at TEXT, UNIQUE(tx_hash, log_index)
      );
    `);
  }
  create(invoice) {
    this.#db.prepare("INSERT INTO invoices VALUES (?, ?, ?)").run(invoice.id, JSON.stringify(invoice), new Date().toISOString());
  }
  get(id) {
    const row = this.#db.prepare("SELECT record FROM invoices WHERE id = ?").get(id);
    if (!row) throw new Error("unknown_invoice");
    return JSON.parse(row.record);
  }
  record(id, proof) {
    const invoice = this.get(id);
    if (proof.amountAtomic !== invoice.usdcAtomic || proof.recipient !== invoice.recipient ||
        proof.token !== invoice.token || proof.chainId !== invoice.chainId) throw new Error("invoice_mismatch");
    this.#db.prepare("INSERT INTO receipts(invoice_id, tx_hash, log_index, proof) VALUES (?, ?, ?, ?)")
      .run(id, proof.txHash, proof.logIndex, JSON.stringify(proof));
  }
  attestExternal(id, externalRef) {
    const ref = textField(externalRef, "external_evidence");
    const result = this.#db.prepare(
      "UPDATE receipts SET external_ref = ?, settled_at = ? WHERE invoice_id = ? AND settled_at IS NULL"
    ).run(ref, new Date().toISOString(), id);
    if (result.changes !== 1) throw new Error("receipt_missing_or_already_settled");
  }
  status(id) {
    this.get(id);
    const row = this.#db.prepare("SELECT proof, external_ref, settled_at FROM receipts WHERE invoice_id = ?").get(id);
    return row ? { state: row.settled_at ? "settled_external" : "receipt_verified_unattributed",
      proof: JSON.parse(row.proof), externalRef: row.external_ref, settledAt: row.settled_at } : { state: "awaiting_payment" };
  }
  syncCompletedLog(filename) {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      let existing = "";
      try { existing = readFileSync(filename, "utf8"); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      const recorded = new Set(existing.split("\n").filter(Boolean).flatMap((line) => {
        try { const row = JSON.parse(line); return row.invoiceId ? [row.invoiceId] : []; }
        catch { return []; }
      }));
      const rows = this.#db.prepare(
        "SELECT invoice_id, proof, external_ref, settled_at FROM receipts WHERE settled_at IS NOT NULL"
      ).all();
      const lines = rows.filter((row) => !recorded.has(row.invoice_id)).map((row) => {
        const proof = JSON.parse(row.proof);
        return JSON.stringify({ invoiceId: row.invoice_id, timestamp: row.settled_at,
          source: row.external_ref, amount: proof.amountAtomic, unit: "USDC_atomic_6",
          tx_hash: proof.txHash, log_index: proof.logIndex });
      });
      if (lines.length) appendFileSync(filename, (existing && !existing.endsWith("\n") ? "\n" : "") + lines.join("\n") + "\n");
      this.#db.exec("COMMIT");
      return lines.length;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }
  close() { this.#db.close(); }
}

async function main() {
  const [dbPath, command, id, argument] = process.argv.slice(2);
  if (!dbPath || !command || !["create", "verify", "attest", "status", "sync-log"].includes(command)) {
    throw new Error("Usage: node commercial-usdc-invoice.mjs <absolute-db-path> create <quote.json> | verify <id> <tx> | attest <id> <external-evidence-ref> | status <id> | sync-log");
  }
  const store = new InvoiceStore(dbPath);
  try {
    if (command === "create") {
      const invoice = prepareInvoice(JSON.parse(await readFile(id, "utf8")));
      store.create(invoice);
      console.log(JSON.stringify(invoice, null, 2));
    } else if (command === "verify") {
      const proof = await verifyInvoiceReceipt(store.get(id), argument);
      store.record(id, proof);
      console.log(JSON.stringify(store.status(id), null, 2));
    } else if (command === "attest") {
      store.attestExternal(id, argument);
      const status = store.status(id);
      store.syncCompletedLog(path.join(path.dirname(dbPath), "completed.log"));
      console.log(JSON.stringify(status, null, 2));
    } else if (command === "sync-log") {
      console.log(JSON.stringify({ added: store.syncCompletedLog(path.join(path.dirname(dbPath), "completed.log")) }));
    } else {
      console.log(JSON.stringify(store.status(id), null, 2));
    }
  } finally { store.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
