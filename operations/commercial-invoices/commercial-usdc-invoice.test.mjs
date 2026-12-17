import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { InvoiceStore, prepareInvoice, verifyInvoiceReceipt, RECIPIENT, USDC } from "./commercial-usdc-invoice.mjs";

const now = Date.parse("2026-12-17T12:00:00Z");
const quote = {
  id: "test-1", customerRef: "test-customer", acceptanceRef: "test-acceptance",
  quoteRef: "test-rate-agreement", subtotalMxn: "3500", taxMxn: "560",
  usdcAmount: "200.123456", quoteValidUntil: "2026-12-17T13:00:00Z",
};
const hash = "0x" + "a".repeat(64);
const blockHash = "0x" + "b".repeat(64);
const topic = (address) => "0x" + "0".repeat(24) + address.slice(2).toLowerCase();
const rpc = (changes = {}) => async (_url, options) => {
  const { method, params } = JSON.parse(options.body);
  const results = {
    eth_chainId: "0x2105",
    eth_getTransactionReceipt: {
      status: "0x1", transactionHash: hash, blockNumber: "0x64", blockHash,
      logs: [{ address: USDC, logIndex: "0x2", topics: [
        "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        topic("0x" + "1".repeat(40)), topic(RECIPIENT),
      ], data: "0x" + (200123456n).toString(16).padStart(64, "0") }],
    },
  };
  const result = method === "eth_getBlockByNumber"
    ? params[0] === "finalized" ? { number: "0x70" }
      : { hash: blockHash, timestamp: "0x" + BigInt(now / 1000 + 60).toString(16) }
    : results[method];
  return { ok: true, json: async () => ({ result: changes[method] ?? result }) };
};
const providers = ["https://a.example", "https://b.example"];

test("quote uses exact units and a Base USDC transfer URI", () => {
  const invoice = prepareInvoice(quote, now);
  assert.equal(invoice.totalMxnCents, "406000");
  assert.equal(invoice.usdcAtomic, "200123456");
  assert.ok(invoice.paymentUri.includes("@8453/transfer?"));
  assert.throws(() => prepareInvoice({ ...quote, quoteValidUntil: "2020-01-01" }, now));
  assert.throws(() => prepareInvoice({ ...quote, usdcAmount: "1.0000001" }, now));
});
test("requires matching finalized receipt from independent providers", async () => {
  const invoice = prepareInvoice(quote, now);
  const proof = await verifyInvoiceReceipt(invoice, hash, rpc(), providers);
  assert.equal(proof.logIndex, "2");
  assert.equal(proof.blockHash, blockHash);
  await assert.rejects(verifyInvoiceReceipt(invoice, hash, rpc({ eth_chainId: "0x1" }), providers));
  await assert.rejects(verifyInvoiceReceipt(invoice, hash, rpc(), [providers[0], providers[0]]));
  await assert.rejects(verifyInvoiceReceipt({ ...invoice, usdcAtomic: "1" }, hash, rpc(), providers));
  await assert.rejects(verifyInvoiceReceipt({ ...invoice, issuedAt: "2026-12-17T12:05:00Z" }, hash, rpc(), providers));
});
test("prevents receipt reuse and requires separate external attribution", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ajolo-invoice-"));
  const store = new InvoiceStore(path.join(dir, "test.sqlite"));
  try {
    const invoice = prepareInvoice(quote, now);
    store.create(invoice);
    store.create({ ...invoice, id: "test-2" });
    const proof = await verifyInvoiceReceipt(invoice, hash, rpc(), providers);
    store.record(invoice.id, proof);
    assert.equal(store.status(invoice.id).state, "receipt_verified_unattributed");
    assert.throws(() => store.record("test-2", proof));
    assert.throws(() => store.attestExternal("test-2", "evidence"));
    store.attestExternal(invoice.id, "test-external-proof");
    assert.equal(store.status(invoice.id).state, "settled_external");
    assert.throws(() => store.attestExternal(invoice.id, "duplicate"));
    const log = path.join(dir, "completed.log");
    assert.equal(store.syncCompletedLog(log), 1);
    assert.equal(store.syncCompletedLog(log), 0);
    assert.equal(JSON.parse(readFileSync(log, "utf8")).invoiceId, invoice.id);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});
