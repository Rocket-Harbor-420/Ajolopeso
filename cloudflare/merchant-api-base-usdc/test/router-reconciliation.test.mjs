import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { initializeRouterScan, reconcileRouterEvents, resolveRouterScanIssue, routerScanConfig, routerScanReady } from "../src/lib/router-reconciliation.js";

const router = "0x" + "11".repeat(20), invoice = "0x" + "22".repeat(32), tx = "0x" + "33".repeat(32);
const blockHash = "0x" + "44".repeat(32), paid = "0x787fcac3b50ab9534e1ef2e289dfa2a75eb9481de9f9061d4773232074751582";
const env = { BASE_INVOICE_ROUTER_ADDRESS: router, BASE_INVOICE_ROUTER_RUNTIME_SHA256: "a".repeat(64), BASE_INVOICE_ROUTER_SCAN_FROM_BLOCK: "100" };
const urls = ["https://a.example", "https://b.example"];
function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../drizzle/0011_router_issue_resolutions.sql", import.meta.url), "utf8"));
  db.exec(`CREATE TABLE ajopeso_orders (id TEXT PRIMARY KEY, chain_id INTEGER, status TEXT, payment_method TEXT,
    router_address TEXT,router_runtime_sha256 TEXT,order_hash TEXT,expires_at TEXT,submitted_transaction_hash TEXT,
    transaction_hash TEXT,confirmed_block TEXT,payer_address TEXT,confirmed_at TEXT);
    CREATE TABLE ajopeso_payment_transaction_claims (transaction_hash TEXT PRIMARY KEY,order_id TEXT,chain_id INTEGER,block_number TEXT,created_at TEXT);
    CREATE TABLE ajopeso_payment_events (id TEXT PRIMARY KEY,order_id TEXT,event_type TEXT,transaction_hash TEXT,created_at TEXT);
    CREATE TABLE ajopeso_refund_requests (transaction_hash TEXT);`);
  const d1 = { prepare(sql) { let args = []; return { bind(...v) { args=v; return this; },
    first() { return db.prepare(sql).get(...args) ?? null; }, all() { return { results: db.prepare(sql).all(...args) }; },
    run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; } }; },
    batch(stmts) { db.exec("BEGIN IMMEDIATE"); try { const r=stmts.map(s=>s.run()); db.exec("COMMIT"); return r; }
      catch(e) { db.exec("ROLLBACK"); throw e; } } };
  return { db, d1 };
}
function transport({ disagree = false, fail = false } = {}) {
  return async (url, req) => {
    const { method, params } = JSON.parse(req.body);
    if (fail) throw Error("offline");
    let result;
    if (method === "eth_chainId") result = "0x2105";
    else if (method === "eth_getBlockByNumber") result = { number: params[0] === "finalized" ? "0x70" : params[0], hash: blockHash };
    else if (method === "eth_getLogs") result = BigInt(params[0].fromBlock) <= 100n && BigInt(params[0].toBlock) >= 100n ? [{
      address: router, topics: [paid, invoice, "0x" + "00".repeat(32), "0x" + "00".repeat(32)], data: "0x00",
      blockNumber: "0x64", logIndex: "0x2", blockHash, transactionHash: disagree && url === urls[1] ? "0x" + "55".repeat(32) : tx }] : [];
    else throw Error("unexpected method");
    return Response.json({ id: 1, result });
  };
}
async function seed(d1, status = "pending") {
  await initializeRouterScan(d1);
  await d1.prepare(`INSERT INTO ajopeso_orders (id,chain_id,status,payment_method,router_address,router_runtime_sha256,order_hash,expires_at)
    VALUES ('order-1',8453,?,'base-invoice-router',?,?,?,'2000-01-01T00:00:00Z')`)
    .bind(status,router,"a".repeat(64),invoice).run();
}
const verify = async ({ claimTxHash }) => {
  await claimTxHash({ transactionHash: tx, orderId: "order-1", blockNumber: "100", payer: "0x" + "66".repeat(20) });
  return { state: "confirmed" };
};
const scan = (db, fetchImpl = transport()) => reconcileRouterEvents({ db, env, urls, fetchImpl, mapOrder: r => r, verifySettlement: verify });

test("finalized event recovers an expired pending order once and resumes cursor", async () => {
  const { db, d1 } = database();
  try {
    await seed(d1);
    assert.equal(await routerScanReady(d1,env),false);
    assert.equal((await scan(d1)).state,"processed");
    assert.equal(db.prepare("SELECT status FROM ajopeso_orders").get().status,"confirmed");
    assert.equal((await scan(d1)).state,"scanned");
    assert.equal(await routerScanReady(d1,env),true);
    assert.equal((await scan(d1)).state,"caught_up");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM ajopeso_payment_events").get().n,1);
  } finally { db.close(); }
});

test("cancelled order is flagged for review without credit", async () => {
  const { db, d1 } = database();
  try {
    await seed(d1,"cancelled");
    assert.equal((await scan(d1)).state,"processed");
    assert.equal(db.prepare("SELECT status FROM ajopeso_orders").get().status,"cancelled");
    assert.equal(db.prepare("SELECT reason FROM ajopeso_router_scan_issues").get().reason,"order_state_conflict");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM ajopeso_payment_transaction_claims").get().n,0);
    await scan(d1); // Cursor is caught up, but the incident still blocks new orders.
    assert.equal(await routerScanReady(d1,env),false);
    const resolution = { transactionHash: tx, logIndex: "2", evidenceRef: "review/incident-123" };
    assert.equal(await resolveRouterScanIssue(d1,env,{ ...resolution, evidenceRef: "" }),"invalid");
    assert.equal(await resolveRouterScanIssue(d1,env,{ ...resolution, logIndex: "3" }),"not_open");
    assert.equal(await resolveRouterScanIssue(d1,env,resolution),"resolved");
    assert.equal(await resolveRouterScanIssue(d1,env,resolution),"not_open");
    assert.equal(await routerScanReady(d1,env),true);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM ajopeso_payment_transaction_claims").get().n,0);
  } finally { db.close(); }
});

test("RPC disagreement and outages never advance or credit", async () => {
  const { db, d1 } = database();
  try {
    await seed(d1);
    await assert.rejects(() => scan(d1,transport({ disagree: true })),/disagreement/);
    await assert.rejects(() => scan(d1,transport({ fail: true })),/unavailable/);
    const cursor = db.prepare("SELECT * FROM ajopeso_router_scan WHERE router_key=?").get(routerScanConfig(env).key);
    assert.equal(cursor.next_block,"100"); assert.equal(cursor.last_error,"router_scan_rpc_unavailable");
    assert.equal(await routerScanReady(d1,env),false);
    assert.equal(db.prepare("SELECT status FROM ajopeso_orders").get().status,"pending");
  } finally { db.close(); }
});
