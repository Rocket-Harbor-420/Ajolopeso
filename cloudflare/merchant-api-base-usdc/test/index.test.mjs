import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash, createHmac, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { privateKeyToAccount } from "viem/accounts";
import { paymentAuthorizationMessage } from "../src/lib/payment-authorization.js";
import { recipientProofMessage } from "../src/lib/recipient-proof.js";
import { recipientProofMessage as nodeRecipientProofMessage } from "../../../server/merchant-recipient-proof.js";
import { verifyRouterPayment } from "../src/lib/base-invoice-router.js";
import { initializeRouterScan, routerScanConfig } from "../src/lib/router-reconciliation.js";
import { Script } from "node:vm";
import { dispatchWebhooks, registerWebhook } from "../src/lib/webhooks.js";
import { handleRequest } from "../src/index.js";
import { restoreBackup } from "../scripts/restore-backup-drill.mjs";

const OPS = "staging-operations-secret-01234567890123456789";
const CUSTOMER_SECRET = "staging-customer-token-hmac-0123456789";
const recipientAccount = privateKeyToAccount(`0x${"33".repeat(32)}`);
const RECIPIENT = `0x${"33".repeat(20)}`;
// Public, deterministic test account. Never funded or used outside local fixtures.
const PAYER = "0x7e5f4552091a69125d5dfcb7b8c2659029395bdf";
const TEST_ORDER_HASH = `0x${"44".repeat(32)}`;
const TEST_SIGNATURES = [
  "0xc0aa674a4f450ec360c1d52b7d67b2f4e924e5a90761dcaf0bc1bec30f41527f40d9f61e16badb96ebe629189681ac7c7c7a1ab19e24a09392ef0da725971d2f1c",
  "0x5de1d9c428e6738711969d6cdcc152bb79a1ca983a0da9697fcafe36e4b6f96a473b0ecdb02752aa62654b1165ea440fd9ec4d9c4ede6409b63b61cddb665fad1c",
];
const TX_HASH = `0x${"55".repeat(32)}`;
const BLOCK_HASH = `0x${"66".repeat(32)}`;
const TOKEN = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

class LocalD1 {
  constructor(db) { this.db = db; }
  prepare(sql) {
    const db = this.db;
    let values = [];
    const statement = {
      isRead: /^\s*SELECT\b/i.test(sql),
      bind(...args) { values = args; return this; },
      first() { return db.prepare(sql).get(...values) ?? null; },
      all() { return { results: db.prepare(sql).all(...values) }; },
      run() { const result = db.prepare(sql).run(...values); return { meta: { changes: Number(result.changes) } }; },
    };
    return statement;
  }
  batch(statements) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = statements.map((statement) => statement.isRead ? statement.all() : statement.run());
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

class LocalR2 {
  constructor() { this.objects = new Map(); }
  async put(key, value, options = {}) { this.objects.set(key, { key, body: String(value), size: String(value).length, uploaded: new Date().toISOString(), customMetadata: options.customMetadata || {} }); }
  async list({ prefix = "", limit = 50, include = [], cursor } = {}) {
    const all = [...this.objects.values()].filter(object => object.key.startsWith(prefix));
    const start = cursor ? Number(cursor) : 0;
    const objects = all.slice(start, start + limit).map(({ customMetadata, ...object }) =>
      include.includes("customMetadata") && !this.omitListMetadata ? { ...object, customMetadata } : object);
    return { objects, truncated: start + limit < all.length, cursor: start + limit < all.length ? String(start + limit) : undefined };
  }
  async get(key) { return this.objects.get(key) || null; }
}

async function createDb({ legacy = false, recipientProof = true } = {}) {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0001_payment_control.sql", "0002_correct_seed_timestamp.sql", "0003_merchant_orders.sql", "0004_rate_limits.sql", "0005_webhooks.sql", "0006_refunds.sql", "0007_accounting.sql", "0008_merchant_staff.sql", "0009_invoice_router.sql", "0011_router_issue_resolutions.sql", "0012_scoped_pilot.sql", "0013_production_payment_orders.sql", "0014_shared_transaction_claims.sql", "0015_recipient_proof.sql"]) {
    if (legacy && file === "0009_invoice_router.sql") continue;
    if (!recipientProof && file === "0015_recipient_proof.sql") continue;
    db.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  return new LocalD1(db);
}

function testEnv(db, overrides = {}) {
  return {
    AJOLPESO_PAYMENT_DB: db,
    AJOLPESO_PAYMENT_BACKUPS: new LocalR2(),
    BACKUP_ENCRYPTION_KEY: "A".repeat(43),
    OPERATIONS_BEARER_TOKEN: OPS,
    CUSTOMER_TOKEN_HMAC_SECRET: CUSTOMER_SECRET,
    RATE_LIMIT_HMAC_SECRET: "staging-rate-limit-hmac-secret-01234567890123456789",
    PAYMENT_MODE: "production",
    PRODUCTION_PAYMENTS_ENABLED: "true",
    PAYMENTS_PAUSED: "true",
    MIN_CONFIRMATIONS: "2",
    BASE_MAINNET_RPC_URL: "https://base-a.example/rpc",
    BASE_MAINNET_RPC_FALLBACK_URL: "https://base-b.example/rpc",
    FETCH: rpcFetch,
    ...overrides,
  };
}

const word = (hex) => `0x${String(hex).replace(/^0x/, "").padStart(64, "0")}`;
function transactionFetch({ payer = PAYER, recipient = RECIPIENT, amount = 123456n } = {}) {
  const input = `0xa9059cbb${recipient.slice(2).padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`;
  const tx = { hash: TX_HASH, blockHash: BLOCK_HASH, from: payer, to: TOKEN, value: "0x0", input };
  const receipt = {
    transactionHash: TX_HASH,
    blockNumber: "0x64",
    blockHash: BLOCK_HASH,
    status: "0x1",
    logs: [{ address: TOKEN, topics: [TRANSFER_TOPIC, word(payer.slice(2)), word(recipient.slice(2))], data: word(amount.toString(16)) }],
  };
  const resolve = ({ method, params, id }) => {
    let result;
    if (method === "eth_chainId") result = "0x2105";
    else if (method === "eth_getCode") result = "0x60016000";
    else if (method === "eth_call") result = word("6");
    else if (method === "eth_getTransactionByHash") result = tx;
    else if (method === "eth_getTransactionReceipt") result = receipt;
    else if (method === "eth_getBlockByNumber" && params[0] === "latest") result = { number: "0x80", hash: `0x${"77".repeat(32)}` };
    else if (method === "eth_getBlockByNumber" && params[0] === "finalized") result = { number: "0x70", hash: `0x${"88".repeat(32)}`, timestamp: `0x${Math.floor(Date.now()/1000).toString(16)}` };
    else if (method === "eth_getBlockByNumber" && params[0] === "0x64") result = { number: "0x64", hash: BLOCK_HASH, timestamp: `0x${Math.floor(Date.now()/1000).toString(16)}` };
    else throw new Error(`Unexpected RPC method ${method}`);
    return { jsonrpc: "2.0", id, result };
  };
  return async (_url, request) => {
    const input = JSON.parse(request.body);
    return { ok: true, json: async () => Array.isArray(input) ? input.map(resolve) : resolve(input) };
  };
}

async function rpcFetch(_url, request) {
  const resolve = ({ method, id }) => {
    const result = method === "eth_chainId" ? "0x2105"
    : method === "eth_getCode" ? "0x60016000"
      : method === "eth_call" ? word("6")
        : method === "eth_getBlockByNumber" ? { number: "0x64", hash: BLOCK_HASH, timestamp: `0x${Math.floor(Date.now()/1000).toString(16)}` }
          : null;
    return { jsonrpc: "2.0", id, result };
  };
  const input = JSON.parse(request.body);
  return { ok: true, json: async () => Array.isArray(input) ? input.map(resolve) : resolve(input) };
}

function request(path, { method = "GET", body, token, idempotencyKey, origin, ip = "192.0.2.10" } = {}) {
  const headers = new Headers();
  headers.set("cf-connecting-ip", ip);
  if (body !== undefined) headers.set("content-type", "application/json");
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);
  if (origin) headers.set("origin", origin);
  return new Request(`https://api.test${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

async function createMerchant(db, env) {
  const response = await handleRequest(request("/v1/operations/merchants", {
    method: "POST", token: OPS,
    body: { name: "Test shop", recipient: RECIPIENT, allowedOrigins: ["https://shop.example"] },
  }), env);
  assert.equal(response.status, 201);
  const merchant = await response.json();
  // Existing test vectors use a fixed recipient without a known signing key.
  db.db.prepare("UPDATE ajopeso_merchants SET recipient_verified_address=recipient,recipient_verified_at=? WHERE id=?")
    .run(new Date().toISOString(), merchant.merchant.id);
  return merchant;
}

async function verifyMerchant(db, env, merchant, account, name, origins) {
  const issuedAt = Date.now();
  const config = { name, chainId: 8453, tokenAddress: TOKEN, recipient: account.address, origins, issuedAt };
  assert.equal(recipientProofMessage(config), nodeRecipientProofMessage(config));
  const signature = await account.signMessage({ message: recipientProofMessage(config) });
  const response = await handleRequest(request(`/v1/operations/merchants/${merchant.merchant.id}/verify-recipient`, {
    method: "POST", token: OPS, body: { issuedAt, signature },
  }), env);
  assert.equal(response.status, 200, await response.clone().text());
}

async function enableIntake(env) {
  const response = await handleRequest(request("/v1/operations/payment-intake", { method: "POST", token: OPS, body: { paused: false } }), env);
  assert.equal(response.status, 200, await response.clone().text());
}

test("recipient verification requires the receiving EOA and blocks orders until verified", async () => {
  const db = await createDb(), env = testEnv(db);
  try {
    const created = await handleRequest(request("/v1/operations/merchants", { method: "POST", token: OPS,
      body: { name: "Proof shop", recipient: recipientAccount.address, allowedOrigins: ["https://shop.example"] } }), env);
    const merchant = await created.json();
    await enableIntake(env);
    const order = () => handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
      idempotencyKey: "proof-order-0001", body: { amountAtomic: "10000" } }), env);
    const blocked = await order();
    assert.equal(blocked.status, 503);
    assert.equal((await blocked.json()).error, "merchant_recipient_unverified");
    const bad = await handleRequest(request(`/v1/operations/merchants/${merchant.merchant.id}/verify-recipient`, {
      method: "POST", token: OPS, body: { issuedAt: Date.now(), signature: "0x" + "11".repeat(65) },
    }), env);
    assert.equal(bad.status, 422);
    await verifyMerchant(db, env, merchant, recipientAccount, "Proof shop", ["https://shop.example"]);
    assert.equal((await order()).status, 201);
    db.db.prepare("UPDATE ajopeso_merchants SET recipient=? WHERE id=?").run(RECIPIENT, merchant.merchant.id);
    assert.equal((await order()).status, 503);
  } finally { db.db.close(); }
});

test("recipient proof migration is authenticated, paused and idempotent", async () => {
  const db = await createDb({ recipientProof: false }), env = testEnv(db);
  try {
    assert.equal((await handleRequest(request("/readyz"), env)).status, 503);
    const migrate = token => handleRequest(request("/v1/operations/migrations/recipient-proof", {
      method: "POST", token, body: { confirm: "MIGRAR TITULARIDAD" },
    }), env);
    assert.equal((await migrate("invalid-operations-token")).status, 401);
    assert.equal((await migrate(OPS)).status, 200);
    assert.equal((await (await migrate(OPS)).json()).changed, false);
    assert.equal((await handleRequest(request("/readyz"), env)).status, 200);
    await enableIntake(env);
    assert.equal((await migrate(OPS)).status, 409);
  } finally { db.db.close(); }
});

test("legacy direct orders survive the authenticated paused router migration", async () => {
  const db = await createDb({ legacy: true }), env = testEnv(db);
  const migrate = (token, confirm = "MIGRAR FACTURAS") => handleRequest(request("/v1/operations/migrations/invoice-router",
    { method: "POST", token, body: { confirm } }), env);
  try {
    assert.equal((await migrate()).status, 401);
    assert.equal((await migrate(OPS, "wrong")).status, 400);
    const merchant = await createMerchant(db, env); await enableIntake(env);
    assert.equal((await migrate(OPS)).status, 409);
    const response = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
      idempotencyKey: "legacy-order-0001", body: { amountAtomic: "123456", expectedPayer: PAYER } }), env);
    assert.equal(response.status, 201); const order = await response.json();
    const pause = await handleRequest(request("/v1/operations/payment-intake", { method: "POST", token: OPS, body: { paused: true } }), env);
    assert.equal(pause.status, 200);
    const first = await migrate(OPS); assert.equal(first.status, 200, await first.clone().text());
    assert.equal((await first.json()).changed, true);
    const second = await migrate(OPS); assert.equal((await second.json()).changed, false);
    const row = await db.prepare("SELECT payment_method, router_address FROM ajopeso_orders WHERE id=?").bind(order.id).first();
    assert.equal(row.payment_method, "direct"); assert.equal(row.router_address, null);
    assert.equal((await (await handleRequest(request("/readyz"), env)).json()).orderSchemaReady, true);
  } finally { db.db.close(); }
});

test("optional router orders require pinned configuration and reconcile only matching finalized events", async () => {
  const db = await createDb(), router = "0x" + "44".repeat(20), code = "0x60016000";
  const runtimeHash = createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex");
  const word = n => BigInt(n).toString(16).padStart(64, "0");
  const addrWord = a => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
  let order, registered = false, txHash = TX_HASH;
  const transport = async (url, req) => {
    const input = JSON.parse(req.body);
    if (Array.isArray(input)) return rpcFetch(url, req);
    const { method, params } = input;
    let result;
    if (method === "eth_getCode" && params[0].toLowerCase() === router) result = code;
    else if (method === "eth_call" && params[0].to.toLowerCase() === router) {
      const data = params[0].data;
      if (data === "0x61d027b3") result = addrWord(RECIPIENT);
      else if (data === "0x5c975abb") result = "0x" + word(0);
      else if (data.startsWith("0xf8a8a076")) result = registered && order && data.slice(10) === order.orderHash.slice(2)
        ? "0x" + addrWord(PAYER).slice(2) + word(order.amountAtomic) + word(Math.floor(Date.parse(order.expiresAt) / 1000)) + word(1)
        : "0x" + "0".repeat(256);
      else throw Error("unexpected router call");
    } else if (method === "eth_getLogs") result = [{ address: router, blockNumber: "0x64", logIndex: "0x1", blockHash: BLOCK_HASH,
      transactionHash: txHash, topics: ["0x787fcac3b50ab9534e1ef2e289dfa2a75eb9481de9f9061d4773232074751582", order.orderHash, addrWord(PAYER), addrWord(TOKEN)], data: "0x" + word(order.amountAtomic) }];
    else if (method === "eth_getBlockByNumber" && /^0x[0-9a-f]+$/.test(params[0])) result = {
      number: params[0], hash: BLOCK_HASH, timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) };
    else if (method === "eth_getBlockByNumber" && ["latest", "finalized"].includes(params[0])) result = {
      number: params[0] === "latest" ? "0x80" : "0x70", hash: BLOCK_HASH };
    else if (method === "eth_getTransactionByHash") result = { hash: txHash, blockHash: BLOCK_HASH, from: PAYER, to: router,
      value: "0x0", input: "0x222ab347" + order.orderHash.slice(2) };
    else if (method === "eth_getTransactionReceipt") result = { transactionHash: txHash, blockNumber: "0x64", blockHash: BLOCK_HASH, status: "0x1", logs: [
      { address: router, topics: ["0x787fcac3b50ab9534e1ef2e289dfa2a75eb9481de9f9061d4773232074751582", order.orderHash, addrWord(PAYER), addrWord(TOKEN)], data: "0x" + word(order.amountAtomic) },
      { address: TOKEN, topics: [TRANSFER_TOPIC, addrWord(PAYER), addrWord(RECIPIENT)], data: "0x" + word(order.amountAtomic) },
    ] };
    else return rpcFetch(url, req);
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  };
  try {
    const env = testEnv(db, { FETCH: transport, BASE_INVOICE_ROUTER_ENABLED: "true", BASE_INVOICE_ROUTER_ADDRESS: router,
      BASE_INVOICE_ROUTER_TREASURY: RECIPIENT, BASE_INVOICE_ROUTER_RUNTIME_SHA256: runtimeHash,
      BASE_INVOICE_ROUTER_SCAN_FROM_BLOCK: "100" });
    await initializeRouterScan(db);
    await db.prepare("INSERT INTO ajopeso_router_scan (router_key,next_block,next_log_index,caught_up_at) VALUES (?,?,'0',?)")
      .bind(routerScanConfig(env).key, "101", new Date().toISOString()).run();
    const merchant = await createMerchant(db, env); await enableIntake(env);
    const body = { amountAtomic: "123456", expectedPayer: PAYER, paymentMethod: "base-invoice-router" };
    const create = (e, b = body) => handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
      idempotencyKey: "router-invoice-001", body: b }), e);
    assert.equal((await create({ ...env, BASE_INVOICE_ROUTER_ENABLED: "false" })).status, 400);
    assert.equal((await create({ ...env, BASE_INVOICE_ROUTER_SCAN_FROM_BLOCK: undefined })).status, 503);
    assert.equal((await create(env, { ...body, expectedPayer: null })).status, 400);
    const response = await create(env); assert.equal(response.status, 201, await response.clone().text());
    order = await response.json();
    assert.equal(order.paymentMethod, "base-invoice-router");
    assert.equal(order.managerRegistration.to, router);
    const read = () => handleRequest(request(`/v1/public/orders/${order.id}`, { token: order.customerToken }), env);
    assert.equal((await (await read()).json()).routerState, "awaiting_registration");
    registered = true;
    const replay = await create(env); assert.equal(replay.status, 200, await replay.clone().text());
    assert.equal((await replay.json()).managerRegistration, undefined, "registered invoices must not be submitted again");
    const ready = await (await read()).json(); assert.equal(ready.routerState, "ready");
    assert.equal(ready.routerPayment.pay.data, "0x222ab347" + order.orderHash.slice(2));
    const disabled = { ...env, BASE_INVOICE_ROUTER_ENABLED: "false" };
    const pausedRead = await handleRequest(request(`/v1/public/orders/${order.id}`, { token: order.customerToken }), disabled);
    assert.equal((await pausedRead.json()).paymentsPaused, true, "disabled router cannot initiate new payments");
    const signer = privateKeyToAccount("0x" + "0".repeat(63) + "1");
    const payerAuthorization = await signer.signMessage({ message: paymentAuthorizationMessage(order, TX_HASH) });
    await verifyRouterPayment({ order, config: { address: router, treasury: RECIPIENT, runtimeSha256: runtimeHash },
      urls: [env.BASE_MAINNET_RPC_URL, env.BASE_MAINNET_RPC_FALLBACK_URL], transactionHash: TX_HASH,
      payerAuthorization, fetchImpl: transport, claimTxHash: async () => true });
    const submit = () => handleRequest(request(`/v1/public/orders/${order.id}/transactions`, { method: "POST", token: order.customerToken,
      body: { transactionHash: TX_HASH, payerAuthorization } }), env);
    const paid = await handleRequest(request(`/v1/public/orders/${order.id}/transactions`, { method: "POST", token: order.customerToken,
      body: { transactionHash: TX_HASH, payerAuthorization } }), disabled);
    assert.equal(paid.status, 200, await paid.clone().text());
    assert.equal((await paid.json()).state, "confirmed");
    assert.equal((await db.prepare("SELECT status FROM ajopeso_orders WHERE id=?").bind(order.id).first()).status, "confirmed");
    assert.equal((await submit()).status, 409);
    const second = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
      idempotencyKey: "router-invoice-002", body }), env);
    assert.equal(second.status, 201); order = await second.json(); txHash = "0x" + "77".repeat(32);
    await db.prepare("UPDATE ajopeso_router_scan SET next_block='100',next_log_index='0' WHERE router_key=?")
      .bind(routerScanConfig(env).key).run();
    const automation = token => handleRequest(request("/v1/automation/router-reconciliation", { method: "POST", token }), disabled);
    assert.equal((await automation(OPS)).status, 401);
    const scoped = createHmac("sha256", OPS).update("ajolopeso-router-reconciliation-v1").digest("base64url");
    const recovered = await automation(scoped);
    assert.equal(recovered.status, 200, await recovered.clone().text());
    assert.equal((await recovered.json()).state, "processed");
    assert.equal((await db.prepare("SELECT status FROM ajopeso_orders WHERE id=?").bind(order.id).first()).status, "confirmed");
  } finally { db.db.close(); }
});

test('operator cannot provision a zero-address recipient', async () => {
  const db = await createDb();
  try {
    const env = testEnv(db);
    const response = await handleRequest(request('/v1/operations/merchants', {
      method: 'POST', token: OPS, body: { name: 'Invalid shop', recipient: '0x' + '0'.repeat(40) },
    }), env);
    assert.equal(response.status, 400);
  } finally { db.db.close(); }
});

test("migrations create a paused Base-USDC control and complete merchant schema idempotently", async () => {
  const db = await createDb();
  const control = await db.prepare("SELECT * FROM ajopeso_payment_control WHERE id = 1").first();
  assert.equal(control.payment_mode, "production");
  assert.equal(control.payments_paused, 1);
  assert.equal(control.chain_id, 8453);
  assert.equal(control.token_decimals, 6);
  assert.equal(control.token_address.toLowerCase(), TOKEN.toLowerCase());
  db.db.exec(await readFile(new URL("../drizzle/0003_merchant_orders.sql", import.meta.url), "utf8"));
  assert.equal(db.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ajopeso_orders'").get().name, "ajopeso_orders");
  db.db.close();
});

test("backup refuses to upload when the atomic read batch fails", async () => {
  const db = await createDb();
  const env = testEnv(db);
  const batch = db.batch.bind(db);
  let attempted = false;
  db.batch = statements => {
    if (statements.every(statement => statement.isRead)) {
      attempted = true;
      throw new Error("simulated D1 read failure");
    }
    return batch(statements);
  };
  const result = await handleRequest(request("/v1/operations/backups", { method: "POST", token: OPS }), env);
  assert.equal(attempted, true);
  assert.equal(result.status, 503);
  assert.equal(env.AJOLPESO_PAYMENT_BACKUPS.objects.size, 0);
  db.db.close();
});

test("operator backups encrypt bounded D1 snapshots into private R2 and list metadata only", async () => {
  const db = await createDb();
  const env = testEnv(db);
  const merchant = await createMerchant(db, env);
  const pilot = await handleRequest(request("/v1/operations/pilot-orders", { method: "POST", token: OPS,
    body: { merchantId: merchant.merchant.id, expectedPayer: PAYER, requestId: crypto.randomUUID() } }), env);
  assert.equal(pilot.status, 201);
  await initializeRouterScan(db);
  await db.prepare("INSERT INTO ajopeso_router_scan (router_key,next_block,next_log_index) VALUES ('fixture','100','2')").run();
  await db.prepare("INSERT INTO ajopeso_router_scan_issues (router_key,transaction_hash,log_index,reason,created_at) VALUES ('fixture',?,'2','unknown_invoice',?)")
    .bind(TX_HASH, new Date().toISOString()).run();
  await db.prepare("INSERT INTO ajopeso_router_scan_resolutions (router_key,transaction_hash,log_index,evidence_ref,resolved_at) VALUES ('fixture',?,'2','review/fixture-123',?)")
    .bind(TX_HASH, new Date().toISOString()).run();
  const saved = await handleRequest(request("/v1/operations/backups", { method: "POST", token: OPS }), env);
  assert.equal(saved.status, 201, await saved.clone().text());
  const backup = await saved.json();
  assert.equal(backup.encrypted, true);
  assert.equal(backup.consistency, "atomic-d1-batch");
  assert.deepEqual(backup.excludedTables, ["ajopeso_rate_limits", "ajopeso_rpc_health_cache"]);
  assert.equal(backup.rowCounts.ajopeso_merchants, 1);
  assert.equal(backup.rowCounts.ajopeso_pilot_orders, 1);
  assert.equal(backup.rowCounts.ajopeso_merchant_audit, 1);
  assert.equal(backup.rowCounts.ajopeso_router_scan, 1);
  assert.equal(backup.rowCounts.ajopeso_router_scan_issues, 1);
  assert.equal(backup.rowCounts.ajopeso_router_scan_resolutions, 1);
  const object = env.AJOLPESO_PAYMENT_BACKUPS.objects.get(backup.objectKey);
  assert.ok(object);
  const envelope = JSON.parse(object.body);
  assert.equal(envelope.format, "ajolopeso-encrypted-backup-v1");
  assert.equal(envelope.algorithm, "AES-256-GCM");
  assert.equal(envelope.ciphertext.includes(RECIPIENT.slice(2)), false);
  const listed = await handleRequest(request("/v1/operations/backups", { token: OPS }), env);
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).backups[0].encrypted, true);
  // Missing metadata cannot prove that an object is unencrypted.
  env.AJOLPESO_PAYMENT_BACKUPS.omitListMetadata = true;
  const unknown = await handleRequest(request("/v1/operations/backups", { token: OPS }), env);
  assert.equal((await unknown.json()).backups[0].encrypted, null);
  env.AJOLPESO_PAYMENT_BACKUPS.omitListMetadata = false;
  assert.equal((await handleRequest(request("/v1/operations/backups?cursor=", { token: OPS }), env)).status, 400);
  assert.equal((await handleRequest(request("/v1/operations/backups"), env)).status, 401);
  assert.equal((await handleRequest(request("/v1/operations/backups", { method: "POST", token: OPS }), { ...env, BACKUP_ENCRYPTION_KEY: undefined })).status, 503);
  const downloadPath = "/v1/operations/backups/download?key=" + encodeURIComponent(backup.objectKey);
  assert.equal((await handleRequest(request(downloadPath), env)).status, 401);
  assert.equal((await handleRequest(request("/v1/operations/backups/download?key=invalid", { token: OPS }), env)).status, 400);
  const downloaded = await handleRequest(request(downloadPath, { token: OPS }), env);
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("cache-control"), "no-store");
  const downloadedText = await downloaded.text();
  const restored = await restoreBackup(downloadedText, env.BACKUP_ENCRYPTION_KEY);
  assert.equal(restored.restored, true);
  assert.equal(restored.paymentsPaused, true);
  assert.deepEqual(restored.rowCounts, backup.rowCounts);
  const tampered = JSON.parse(downloadedText);
  tampered.ciphertext = (tampered.ciphertext[0] === "A" ? "B" : "A") + tampered.ciphertext.slice(1);
  await assert.rejects(restoreBackup(JSON.stringify(tampered), env.BACKUP_ENCRYPTION_KEY));
  db.db.close();
});

test("backup listing requests metadata and resumes with the opaque cursor", async () => {
  const db = await createDb();
  try {
    const env = testEnv(db), bucket = env.AJOLPESO_PAYMENT_BACKUPS;
    for (let i = 0; i < 51; i++) await bucket.put(`ajolopeso/backups/fixture-${i}`, "fixture", {
      customMetadata: { format: "ajolopeso-encrypted-backup-v1" },
    });
    const first = await (await handleRequest(request("/v1/operations/backups", { token: OPS }), env)).json();
    assert.equal(first.backups.length, 50); assert.equal(first.truncated, true);
    assert.equal(first.backups[0].encrypted, true);
    const next = await (await handleRequest(request("/v1/operations/backups?cursor=" + encodeURIComponent(first.cursor), { token: OPS }), env)).json();
    assert.equal(next.backups.length, 1); assert.equal(next.truncated, false); assert.equal(next.cursor, null);
    assert.notEqual(next.backups[0].objectKey, first.backups[0].objectKey);
  } finally { db.db.close(); }
});

test("router incident disposition requires operator authentication and never credits a payment", async () => {
  const db = await createDb();
  try {
    const router = "0x" + "11".repeat(20);
    const env = testEnv(db, { BASE_INVOICE_ROUTER_ADDRESS: router, BASE_INVOICE_ROUTER_RUNTIME_SHA256: "a".repeat(64), BASE_INVOICE_ROUTER_SCAN_FROM_BLOCK: "100" });
    await initializeRouterScan(db);
    const key = router + ":" + "a".repeat(64);
    await db.prepare("INSERT INTO ajopeso_router_scan_issues (router_key,transaction_hash,log_index,reason,created_at) VALUES (?,?,'2','unknown_invoice',?)")
      .bind(key, TX_HASH, new Date().toISOString()).run();
    const path = "/v1/operations/router-reconciliation/resolve";
    const body = { transactionHash: TX_HASH, logIndex: "2", evidenceRef: "review/fixture-123" };
    assert.equal((await handleRequest(request(path, { method: "POST", body }), env)).status, 401);
    assert.equal((await handleRequest(request(path, { method: "POST", token: OPS, body: { ...body, evidenceRef: "" } }), env)).status, 400);
    assert.equal((await handleRequest(request(path, { method: "POST", token: OPS, body }), env)).status, 200);
    assert.equal((await handleRequest(request(path, { method: "POST", token: OPS, body }), env)).status, 409);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM ajopeso_payment_transaction_claims").first()).n, 0);
  } finally { db.db.close(); }
});

test("health endpoint is available and explicitly reports no payment intake", async () => {
  const response = await handleRequest(request("/healthz"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: "ajolopeso-merchant-api", paymentIntakeOpen: false });
  const spec = await handleRequest(request("/openapi.json"));
  assert.equal(spec.status, 200);
  const body = await spec.json();
  assert.equal(body.openapi, "3.1.0");
  for (const path of ["/v1/operations/pilot-orders", "/v1/operations/pilot-orders/{orderId}/close"]) {
    assert.deepEqual(body.paths[path].post.security, [{ OperationsBearer: [] }]);
  }
  assert.deepEqual(body.paths["/v1/operations/pilot-orders"].post.requestBody.content["application/json"].schema.required,
    ["merchantId", "expectedPayer", "requestId"]);
  assert.ok(body.paths["/v1/operations/merchants/{merchantId}/rotate-key"]);
  assert.ok(body.paths["/v1/operations/payment-intake"]);
  assert.ok(body.paths["/v1/operations/router-reconciliation"]);
  assert.ok(body.paths["/v1/automation/router-reconciliation"]);
  assert.ok(body.paths["/v1/merchant/orders/export.csv"]);
  assert.ok(body.paths["/v1/public/orders/{orderId}/transactions"]);
  assert.ok(body.paths["/pay/{orderId}"]);
  assert.ok(body.paths["/v1/merchant/orders"].get.responses["429"]);
  assert.ok(body.paths["/v1/public/orders/{orderId}/transactions"].post.responses["429"]);
  const dashboard = await handleRequest(request("/merchant"));
  assert.equal(dashboard.status, 200);
  assert.match(dashboard.headers.get("content-security-policy"), /default-src 'none'/);
  const dashboardBody = await dashboard.text();
  assert.match(dashboardBody, /MAINNET/);
  assert.match(dashboardBody, /refund-verify/);
  assert.doesNotThrow(() => new Script(dashboardBody.match(/<script>([\s\S]*?)<\/script>/)[1]));
  assert.match(dashboardBody, /no se guarda en el navegador/);
  assert.doesNotMatch(dashboardBody, /localStorage|sessionStorage/);
  assert.match(dashboardBody, /BigInt\(order\.amountAtomic\)/);
  const buyer = await handleRequest(request("/pay/123e4567-e89b-42d3-a456-426614174000"));
  assert.equal(buyer.status, 200);
  assert.match(buyer.headers.get("content-security-policy"), /default-src 'none'/);
  const buyerBody = await buyer.text();
  assert.match(buyerBody, /eth_sendTransaction/);
  assert.match(buyerBody, /eth_switchEthereumChain|wallet_switchEthereumChain/);
  assert.match(buyerBody, /history\.replaceState/);
  assert.match(buyerBody, /No se solicita una aprobación de tokens/);
  assert.match(buyerBody, /eth_estimateGas/);
});

test("readiness requires D1, two independent healthy Base RPCs and strong configured secrets", async () => {
  const db = await createDb();
  const env = testEnv(db);
  const response = await handleRequest(request("/readyz"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.databaseHealthy, true);
  assert.equal(body.paymentControlHealthy, true);
  assert.equal(body.rpcEndpointsHealthy, 2);
  assert.equal(body.backupStorageConfigured, true);
  assert.equal(body.paymentIntakeOpen, false, "the durable control row is paused");
  const failed = await handleRequest(request("/readyz"), { ...env, BASE_MAINNET_RPC_FALLBACK_URL: "https://base-a.example/other" });
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).rpcChecks, 0);
  const missingConfirmations = await handleRequest(request("/readyz"), { ...env, MIN_CONFIRMATIONS: undefined });
  assert.equal(missingConfirmations.status, 503);
  assert.equal((await missingConfirmations.json()).confirmationPolicyConfigured, false);
  const missingRateLimitSecret = await handleRequest(request("/readyz"), { ...env, RATE_LIMIT_HMAC_SECRET: undefined });
  assert.equal(missingRateLimitSecret.status, 503);
  assert.equal((await missingRateLimitSecret.json()).secretsConfigured, false);
  const missingBackupKey = await handleRequest(request("/readyz"), { ...env, BACKUP_ENCRYPTION_KEY: undefined });
  assert.equal(missingBackupKey.status, 503);
  assert.equal((await missingBackupKey.json()).backupStorageConfigured, false);
  const missingBackupBucket = await handleRequest(request("/readyz"), { ...env, AJOLPESO_PAYMENT_BACKUPS: undefined });
  assert.equal(missingBackupBucket.status, 503);
  assert.equal((await missingBackupBucket.json()).backupStorageConfigured, false);
  db.db.close();
});

test("operator rotates and revokes merchant keys with atomic audit records", async () => {
  const db = await createDb();
  const env = testEnv(db);
  const merchant = await createMerchant(db, env);
  assert.equal(db.db.prepare("SELECT action FROM ajopeso_merchant_audit WHERE merchant_id=? ORDER BY created_at LIMIT 1").get(merchant.merchant.id).action, "created");
  const rotated = await handleRequest(request(`/v1/operations/merchants/${merchant.merchant.id}/rotate-key`, { method: "POST", token: OPS }), env);
  assert.equal(rotated.status, 200);
  const nextKey = (await rotated.json()).apiKey;
  assert.ok(nextKey);
  const oldKey = await handleRequest(request("/v1/merchant/orders", { token: merchant.apiKey }), env);
  assert.equal(oldKey.status, 401);
  const newKey = await handleRequest(request("/v1/merchant/orders", { token: nextKey }), env);
  assert.equal(newKey.status, 200);
  const disabled = await handleRequest(request(`/v1/operations/merchants/${merchant.merchant.id}/disable`, { method: "POST", token: OPS }), env);
  assert.equal(disabled.status, 200);
  const revoked = await handleRequest(request("/v1/merchant/orders", { token: nextKey }), env);
  assert.equal(revoked.status, 403);
  assert.deepEqual(db.db.prepare("SELECT action FROM ajopeso_merchant_audit WHERE merchant_id=? ORDER BY rowid").all(merchant.merchant.id).map((row) => row.action), ["created", "api_key_rotated", "disabled"]);
  db.db.close();
});

test("merchant order listing is rate-limited per merchant and returns Retry-After", async (t) => {
  // Keep the loop in one rate-limit window even when CI runs at a minute boundary.
  t.mock.method(Date, "now", () => 1770000000000);
  const db = await createDb();
  const env = testEnv(db);
  const merchant = await createMerchant(db, env);
  let last;
  for (let i = 0; i < 121; i++) {
    last = await handleRequest(request("/v1/merchant/orders", { token: merchant.apiKey, ip: `192.0.2.${(i % 200) + 1}` }), env);
  }
  assert.equal(last.status, 429);
  assert.equal((await last.json()).error, "rate_limited");
  assert.ok(Number(last.headers.get("retry-after")) >= 1);
  const count = db.db.prepare("SELECT MAX(hits) AS hits FROM ajopeso_rate_limits").get();
  assert.equal(Number(count.hits), 121);
});

test("scoped pilot schema migration is required for readiness", async () => {
  const db = await createDb(), env = testEnv(db);
  db.db.exec("DROP TABLE ajopeso_pilot_orders");
  assert.equal((await handleRequest(request("/readyz"), env)).status, 503);
  db.db.exec(await readFile(new URL("../drizzle/0012_scoped_pilot.sql", import.meta.url), "utf8"));
  assert.equal((await handleRequest(request("/readyz"), env)).status, 200);
  await enableIntake(env);
  assert.equal((await handleRequest(request("/v1/operations/pilot-orders", {
    method: "POST", token: OPS, body: { merchantId: crypto.randomUUID(), expectedPayer: PAYER, requestId: crypto.randomUUID() },
  }), env)).status, 503);
});

test("scoped pilot keeps global intake paused, limits amount and revokes checkout", async () => {
  const db = await createDb(), env = testEnv(db);
  const merchant = await createMerchant(db, env);
  const body = { merchantId: merchant.merchant.id, expectedPayer: PAYER, requestId: crypto.randomUUID() };
  const pilot = (token, data = body) => handleRequest(request("/v1/operations/pilot-orders", { method: "POST", token, body: data }), env);
  assert.equal((await pilot("x".repeat(40))).status, 401);
  assert.equal((await pilot(OPS, { ...body, amountAtomic: "999999" })).status, 400);
  assert.equal((await pilot(OPS, { ...body, expectedPayer: `0x${"0".repeat(40)}` })).status, 400);
  const created = await pilot(OPS); assert.equal(created.status, 201);
  const order = await created.json();
  assert.equal(order.amountAtomic, "10000");
  assert.equal(order.expectedPayer, PAYER);
  const replay = await pilot(OPS); assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, order.id);
  const control = await handleRequest(request("/v1/operations/payment-intake", { token: OPS }), env);
  assert.equal((await control.json()).paused, true);
  const ordinary = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
    idempotencyKey: "ordinary-order-1", body: { amountAtomic: "10000", expectedPayer: PAYER } }), env);
  assert.equal((await ordinary.json()).error, "payments_paused");
  const checkout = () => handleRequest(request(`/v1/public/orders/${order.id}`, { token: order.customerToken }), env);
  assert.equal((await (await checkout()).json()).paymentsPaused, false);
  assert.equal((await handleRequest(request(`/v1/operations/pilot-orders/${order.id}/close`, { method: "POST", token: OPS }), env)).status, 200);
  assert.equal((await (await checkout()).json()).paymentsPaused, true);
  assert.equal((await pilot(OPS)).status, 409, "closed pilot cannot be reopened by replay");
  const second = await pilot(OPS, { ...body, requestId: crypto.randomUUID() });
  const secondOrder = await second.json();
  await handleRequest(request("/v1/operations/payment-intake", { method: "POST", token: OPS, body: { paused: true } }), env);
  const afterPause = await handleRequest(request(`/v1/public/orders/${secondOrder.id}`, { token: secondOrder.customerToken }), env);
  assert.equal((await afterPause.json()).paymentsPaused, true, "emergency pause closes pilots too");
});

test("orders stay paused, merchant keys are hashed, and idempotent orders list and cancel", async () => {
  const db = await createDb();
  const env = testEnv(db);
  const merchant = await createMerchant(db, env);
  assert.equal(merchant.keyShownOnce, true);
  assert.equal(db.db.prepare("SELECT api_key_sha256 FROM ajopeso_merchants WHERE id=?").get(merchant.merchant.id).api_key_sha256.length, 64);
  assert.notEqual(db.db.prepare("SELECT api_key_sha256 FROM ajopeso_merchants WHERE id=?").get(merchant.merchant.id).api_key_sha256, merchant.apiKey);
  const orderBody = { amountAtomic: "123456", expectedPayer: PAYER, ttlSeconds: 900 };
  const paused = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey, idempotencyKey: "invoice-000001", body: orderBody }), env);
  assert.equal(paused.status, 503);
  assert.equal((await paused.json()).error, "payments_paused");
  await enableIntake(env);
  const liveHealth = await handleRequest(request("/healthz"), env);
  assert.equal((await liveHealth.json()).paymentIntakeOpen, true);
  const selfPayer = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
    idempotencyKey: "self-payer-0001", body: { amountAtomic: "10000", expectedPayer: RECIPIENT } }), env);
  assert.equal(selfPayer.status, 400);
  const first = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey, idempotencyKey: "invoice-000001", body: orderBody }), env);
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.chainId, 8453);
  assert.equal(firstBody.tokenSymbol, "USDC");
  assert.equal(firstBody.amountAtomic, "123456");
  const replay = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey, idempotencyKey: "invoice-000001", body: orderBody }), env);
  const replayBody = await replay.json();
  assert.equal(replay.status, 200);
  assert.equal(replayBody.id, firstBody.id);
  assert.equal(replayBody.customerToken, firstBody.customerToken);
  assert.equal(replayBody.replayed, true);
  const conflict = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey, idempotencyKey: "invoice-000001", body: { ...orderBody, amountAtomic: "123457" } }), env);
  assert.equal(conflict.status, 409);
  const publicRead = await handleRequest(request(`/v1/public/orders/${firstBody.id}`, { token: firstBody.customerToken, origin: "https://shop.example" }), env);
  assert.equal(publicRead.status, 200);
  assert.equal((await publicRead.json()).paymentsPaused, false);
  const stolen = await handleRequest(request(`/v1/public/orders/${firstBody.id}`, { token: "x".repeat(43) }), env);
  assert.equal(stolen.status, 404);
  const listed = await handleRequest(request("/v1/merchant/orders?limit=10", { token: merchant.apiKey }), env);
  assert.equal((await listed.json()).total, 1);
  const cancellation = await handleRequest(request(`/v1/merchant/orders/${firstBody.id}/cancel`, { method: "POST", token: merchant.apiKey }), env);
  assert.equal(cancellation.status, 200);
  assert.equal((await cancellation.json()).status, "cancelled");
  assert.equal((await db.prepare("SELECT COUNT(*) AS total FROM ajopeso_payment_events WHERE order_id=? AND event_type='order.cancelled'").bind(firstBody.id).first()).total, 1);
  const filtered = await handleRequest(request("/v1/merchant/orders?status=cancelled&q=" + firstBody.id, { token: merchant.apiKey }), env);
  assert.equal(filtered.status, 200);
  assert.equal((await filtered.json()).total, 1);
  const invalidFilter = await handleRequest(request("/v1/merchant/orders?status=refunded", { token: merchant.apiKey }), env);
  assert.equal(invalidFilter.status, 400);
  const csv = await handleRequest(request("/v1/merchant/orders/export.csv?status=cancelled", { token: merchant.apiKey }), env);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv/);
  assert.match(await csv.text(), /order_id,status,chain_id,token_address/);
  const expires = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey, idempotencyKey: "invoice-expired-0001", body: orderBody }), env);
  const expiredOrder = await expires.json();
  await db.prepare("UPDATE ajopeso_orders SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").bind(expiredOrder.id).run();
  const expiredPublic = await handleRequest(request(`/v1/public/orders/${expiredOrder.id}`, { token: expiredOrder.customerToken, origin: "https://shop.example" }), env);
  assert.equal((await expiredPublic.json()).status, "expired");
  const expiredPayment = await handleRequest(request(`/v1/public/orders/${expiredOrder.id}/transactions`, { method: "POST", token: expiredOrder.customerToken, origin: "https://shop.example", body: { transactionHash: TX_HASH } }), env);
  assert.equal(expiredPayment.status, 409);
  assert.equal((await expiredPayment.json()).error, "order_expired");
  assert.equal(expiredPayment.headers.get("access-control-allow-origin"), "https://shop.example");
  db.db.close();
});

test("failed operator authentication is rate-limited by a privacy-preserving client IP key", async () => {
  const db = await createDb();
  const env = testEnv(db);
  let last;
  for (let i = 0; i < 61; i++) {
    last = await handleRequest(request("/v1/operations/merchants", { method: "POST", token: "wrong-operations-secret-0123456789" }), env);
  }
  assert.equal(last.status, 429);
  assert.equal((await last.json()).error, "rate_limited");
  assert.equal((await handleRequest(request("/v1/operations/merchants", { method: "POST", token: "wrong-operations-secret-0123456789", ip: "192.0.2.11" }), env)).status, 401);
  const keys = db.db.prepare("SELECT rate_key FROM ajopeso_rate_limits").all();
  assert.ok(keys.length >= 1);
  assert.ok(keys.every(({ rate_key }) => /^[0-9a-f]{64}$/.test(rate_key)));
  db.db.close();
});

test("operator cannot open intake until production opt-in, valid RPCs and D1 control are present", async () => {
  const db = await createDb();
  const env = testEnv(db, { PRODUCTION_PAYMENTS_ENABLED: "false" });
  const response = await handleRequest(request("/v1/operations/payment-intake", { method: "POST", token: OPS, body: { paused: false } }), env);
  assert.equal(response.status, 503);
  assert.equal((await db.prepare("SELECT payments_paused FROM ajopeso_payment_control WHERE id=1").first()).payments_paused, 1);
  db.db.close();
});

test("Base receipt verification confirms once and rejects replay of the same transaction for another order", async () => {
  const db = await createDb();
  const env = testEnv(db, { FETCH: transactionFetch() });
  const merchant = await createMerchant(db, env);
  const secret = "A".repeat(43);
  await assert.rejects(registerWebhook(db, env, merchant.merchant.id, "https://127.0.0.1/hook", secret));
  const endpoint = await registerWebhook(db, env, merchant.merchant.id, "https://merchant.example.com/ajolopeso", secret);
  await enableIntake(env);
  const create = async (key) => {
    const response = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey, idempotencyKey: key, body: { amountAtomic: "123456", expectedPayer: PAYER } }), env);
    assert.equal(response.status, 201);
    const order = await response.json();
    const id = key.endsWith("1") ? "123e4567-e89b-42d3-a456-426614174001" : "123e4567-e89b-42d3-a456-426614174002";
    db.db.exec("PRAGMA foreign_keys=OFF");
    db.db.prepare("UPDATE ajopeso_orders SET id=?, order_hash=? WHERE id=?").run(id, TEST_ORDER_HASH, order.id);
    db.db.prepare("UPDATE ajopeso_payment_events SET order_id=? WHERE order_id=?").run(id, order.id);
    db.db.prepare("UPDATE ajopeso_order_context SET order_id=? WHERE order_id=?").run(id, order.id);
    return { ...order, id, orderHash: TEST_ORDER_HASH };
  };
  const first = await create("invoice-verify-0001");
  const unsigned = await handleRequest(request(`/v1/public/orders/${first.id}/transactions`, { method: "POST", token: first.customerToken, body: { transactionHash: TX_HASH } }), env);
  assert.equal(unsigned.status, 400);
  const verify = await handleRequest(request(`/v1/public/orders/${first.id}/transactions`, { method: "POST", token: first.customerToken, origin: "https://shop.example", body: { transactionHash: TX_HASH, payerAuthorization: TEST_SIGNATURES[0] } }), env);
  assert.equal(verify.status, 200, await verify.clone().text());
  assert.equal((await verify.json()).state, "confirmed");
  const stored = await db.prepare("SELECT status, transaction_hash, payer_address FROM ajopeso_orders WHERE id=?").bind(first.id).first();
  assert.equal(stored.status, "confirmed");
  assert.equal(stored.transaction_hash, TX_HASH);
  assert.equal(stored.payer_address, PAYER);
  const csv = await handleRequest(request(`/v1/merchant/orders/export.csv?status=confirmed&q=${TX_HASH}`, { token: merchant.apiKey }), env);
  assert.equal(csv.status, 200);
  const exportBody = await csv.text();
  assert.match(exportBody, new RegExp(TX_HASH));
  assert.match(exportBody, /confirmed/);
  const second = await create("invoice-verify-0002");
  const wrongProof = await handleRequest(request(`/v1/public/orders/${second.id}/transactions`, { method: "POST", token: second.customerToken, body: { transactionHash: TX_HASH, payerAuthorization: TEST_SIGNATURES[0] } }), env);
  assert.equal(wrongProof.status, 422);
  const duplicate = await handleRequest(request(`/v1/public/orders/${second.id}/transactions`, { method: "POST", token: second.customerToken, origin: "https://shop.example", body: { transactionHash: TX_HASH, payerAuthorization: TEST_SIGNATURES[1] } }), env);
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error, "transaction_already_claimed");
  assert.equal(db.db.prepare("SELECT COUNT(*) AS total FROM ajopeso_orders WHERE status='confirmed'").get().total, 1);
  let deliveries = 0;
  const receive = async (url, options) => {
    assert.equal(url, "https://merchant.example.com/ajolopeso");
    assert.equal(options.redirect, "error");
    const timestamp = options.headers["x-ajolopeso-timestamp"];
    const signature = createHmac("sha256", secret).update(timestamp + "." + options.body).digest("hex");
    assert.equal(options.headers["x-ajolopeso-signature"], "sha256=" + signature);
    assert.equal(JSON.parse(options.body).data.orderId, first.id);
    deliveries++;
    return { ok: deliveries > 1, status: deliveries > 1 ? 204 : 503 };
  };
  assert.equal((await dispatchWebhooks(db, env, receive)).failed, 1);
  assert.equal((await dispatchWebhooks(db, env, receive)).claimed, 0, "backoff prevents immediate retry");
  db.db.exec("UPDATE ajopeso_webhook_deliveries SET next_attempt_at='2000-01-01T00:00:00.000Z'");
  assert.equal((await dispatchWebhooks(db, env, receive)).delivered, 1);
  assert.equal((await dispatchWebhooks(db, env, receive)).claimed, 0, "delivered events are not resent");
  const disabled = await handleRequest(request(`/v1/operations/webhooks/${endpoint.endpointId}/disable`, { method: "POST", token: OPS }), env);
  assert.equal(disabled.status, 200);
  // Exercise recovery with a populated, locally verified payment and its dependent records.
  const entry = await handleRequest(request("/v1/merchant/accounting/entries", { method: "POST", token: merchant.apiKey,
    idempotencyKey: "backup-receipt-001", body: { entryType: "receipt", orderId: first.id,
      kind: "internal_validation", bucket: "general", evidenceRef: "fixture-receipt-001" } }), env);
  assert.equal(entry.status, 201, await entry.clone().text());
  const refund = await handleRequest(request("/v1/merchant/refunds", { method: "POST", token: merchant.apiKey,
    body: { orderId: first.id } }), env);
  assert.equal(refund.status, 201, await refund.clone().text());
  const backupResponse = await handleRequest(request("/v1/operations/backups", { method: "POST", token: OPS }), env);
  assert.equal(backupResponse.status, 201, await backupResponse.clone().text());
  const backup = await backupResponse.json();
  const download = await handleRequest(request("/v1/operations/backups/download?key=" + encodeURIComponent(backup.objectKey), { token: OPS }), env);
  assert.equal(download.status, 200);
  const restored = await restoreBackup(await download.text(), env.BACKUP_ENCRYPTION_KEY);
  assert.equal(restored.restored, true);
  assert.deepEqual(restored.rowCounts, backup.rowCounts);
  assert.equal(restored.rowCounts.ajopeso_orders, 2);
  assert.equal(restored.rowCounts.ajopeso_payment_transaction_claims, 1);
  assert.equal(restored.rowCounts.ajopeso_accounting_entries, 1);
  assert.equal(restored.rowCounts.ajopeso_refund_requests, 1);
  assert.equal(restored.rowCounts.ajopeso_webhook_deliveries, 1);
  assert.equal(restored.integrity.paymentClaims, true);
  db.db.prepare("UPDATE ajopeso_payment_transaction_claims SET block_number='999' WHERE order_id=?").run(first.id);
  const inconsistent = await (await handleRequest(request("/v1/operations/backups", { method: "POST", token: OPS }), env)).json();
  const inconsistentDownload = await handleRequest(request("/v1/operations/backups/download?key=" + encodeURIComponent(inconsistent.objectKey), { token: OPS }), env);
  await assert.rejects(restoreBackup(await inconsistentDownload.text(), env.BACKUP_ENCRYPTION_KEY), /inconsistent_payment_records/);
  db.db.close();
});

test("full refund requests are scoped and verify a separate merchant transfer without sending funds", async () => {
  const db = await createDb();
  try {
    const env = testEnv(db, { FETCH: transactionFetch() });
    const created = await handleRequest(request("/v1/operations/merchants", { method: "POST", token: OPS,
      body: { name: "Refund merchant", recipient: PAYER } }), env);
    const merchant = await created.json();
    db.db.prepare("UPDATE ajopeso_merchants SET recipient_verified_address=recipient,recipient_verified_at=? WHERE id=?")
      .run(new Date().toISOString(), merchant.merchant.id);
    await enableIntake(env);
    const orderResponse = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
      idempotencyKey: "refund-order-0001", body: { amountAtomic: "123456", expectedPayer: RECIPIENT } }), env);
    const order = await orderResponse.json();
    db.db.prepare("UPDATE ajopeso_orders SET status='confirmed',transaction_hash=?,payer_address=?,confirmed_block='99' WHERE id=?")
      .run(`0x${"99".repeat(32)}`, RECIPIENT, order.id);
    const make = () => handleRequest(request("/v1/merchant/refunds", { method: "POST", token: merchant.apiKey, body: { orderId: order.id } }), env);
    const refund = await (await make()).json();
    const publicStatus = async () => (await (await handleRequest(request("/v1/public/orders/" + order.id, { token: order.customerToken }), env)).json());
    assert.equal((await publicStatus()).paymentState, "refund_requested");
    assert.equal((await publicStatus()).refundTransactionHash, null);
    assert.equal(refund.payer, PAYER);
    assert.equal(refund.recipient, RECIPIENT);
    assert.equal((await (await make()).json()).id, refund.id, "one full refund per order");
    const fixedId = "123e4567-e89b-42d3-a456-426614174001";
    db.db.prepare("UPDATE ajopeso_refund_requests SET id=?,order_hash=? WHERE id=?").run(fixedId, TEST_ORDER_HASH, refund.id);
    const verify = signature => handleRequest(request(`/v1/merchant/refunds/${fixedId}/verify`, { method: "POST", token: merchant.apiKey,
      body: { transactionHash: TX_HASH, payerAuthorization: signature } }), env);
    assert.equal((await verify(TEST_SIGNATURES[1])).status, 422);
    const confirmed = await verify(TEST_SIGNATURES[0]);
    assert.equal(confirmed.status, 200, await confirmed.clone().text());
    assert.equal((await confirmed.json()).refund.status, "confirmed");
    const refunded = await publicStatus();
    assert.equal(refunded.status, "confirmed", "the original payment remains confirmed");
    assert.equal(refunded.paymentState, "refunded");
    assert.equal(refunded.refundTransactionHash, TX_HASH);
    assert.equal((await verify(TEST_SIGNATURES[0])).status, 200, "verification is idempotent");
    const list = await handleRequest(request("/v1/merchant/refunds", { token: merchant.apiKey }), env);
    assert.equal((await list.json()).refunds.length, 1);
  } finally { db.db.close(); }
});

test("accounting separates internal, external, restricted, costs and refunds with scoped idempotent history", async () => {
  const db=await createDb(), env=testEnv(db), merchant=await createMerchant(db,env);
  const other=await createMerchant(db,env);
  await enableIntake(env);
  async function order(key,amount) {
    const response=await handleRequest(request("/v1/merchant/orders",{method:"POST",token:merchant.apiKey,
      idempotencyKey:key,body:{amountAtomic:amount}}),env);
    assert.equal(response.status,201);
    const value=await response.json();
    db.db.prepare("UPDATE ajopeso_orders SET status='confirmed',transaction_hash=?,payer_address=?,confirmed_at=?,confirmed_block='100' WHERE id=?")
      .run("0x"+key.slice(-1).repeat(64),PAYER,new Date().toISOString(),value.id);
    return value.id;
  }
  const a=await order("order-test-1","1000000"), b=await order("order-test-2","2000000"), c=await order("order-test-3","3000000");
  async function append(body,key,token=merchant.apiKey) {
    return handleRequest(request("/v1/merchant/accounting/entries",{method:"POST",token,idempotencyKey:key,body}),env);
  }
  const receipt=(orderId,kind,bucket="general",restrictionRef)=>({entryType:"receipt",orderId,kind,bucket,restrictionRef,evidenceRef:"receipt-123"});
  assert.equal((await append(receipt(a,"internal_validation"),"entry-key-001")).status,201);
  assert.equal((await append(receipt(b,"commercial"),"entry-key-002")).status,201);
  assert.equal((await append(receipt(c,"grant","restricted","grant-123"),"entry-key-003")).status,201);
  const replay=await append(receipt(b,"commercial"),"entry-key-002");
  assert.equal((await replay.json()).replayed,true);
  assert.equal((await append(receipt(b,"donation"),"entry-key-002")).status,409);
  assert.equal((await append(receipt(a,"commercial"),"entry-key-004",other.apiKey)).status,404);
  const expense={entryType:"expense",expenseId:crypto.randomUUID(),state:"committed",currency:"USDC",amountAtomic:"500000",
    occurredAt:"2026-12-17T00:00:00.000Z",bucket:"general",evidenceRef:"invoice-123"};
  assert.equal((await append(expense,"expense-key-001")).status,201);
  let report=await (await handleRequest(request("/v1/merchant/accounting",{token:merchant.apiKey}),env)).json();
  assert.equal(report.totals.internalUSDC,"1000000");
  assert.equal(report.totals.externalGeneralUSDC,"2000000");
  assert.equal(report.totals.externalRestrictedUSDC,"3000000");
  assert.equal(report.totals.netAvailableUSDC.general,"1500000");
  assert.equal((await append({...expense,state:"paid"},"expense-key-002")).status,201);
  assert.equal((await append({...expense,state:"cancelled"},"expense-key-003")).status,409);
  report=await (await handleRequest(request("/v1/merchant/accounting",{token:merchant.apiKey}),env)).json();
  assert.equal(report.totals.netAvailableUSDC.general,"1500000");
  assert.equal(report.totals.paidCosts["USDC:general"],"500000");
  assert.deepEqual(report.totals.committedCosts,{});
  const refundResponse=await handleRequest(request("/v1/merchant/refunds",{method:"POST",token:merchant.apiKey,body:{orderId:c}}),env);
  assert.equal(refundResponse.status,201);
  db.db.prepare("UPDATE ajopeso_refund_requests SET status='confirmed',transaction_hash=?,confirmed_at=? WHERE order_id=?")
    .run("0x"+"f".repeat(64),new Date().toISOString(),c);
  report=await (await handleRequest(request("/v1/merchant/accounting",{token:merchant.apiKey}),env)).json();
  assert.equal(report.totals.refundedExternalRestrictedUSDC,"3000000");
  assert.equal(report.totals.netAvailableUSDC.restricted,"0");
  const otherReport=await (await handleRequest(request("/v1/merchant/accounting",{token:other.apiKey}),env)).json();
  assert.equal(otherReport.receipts.length,0);
  assert.equal((await handleRequest(request("/v1/merchant/accounting"),env)).status,401);
});

test("accounting controls render and generated dashboard scripts parse", async () => {
  const response=await handleRequest(request("/merchant"),testEnv(await createDb()));
  const html=await response.text();
  assert.match(html,/Contabilidad y conciliación/);
  const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);new Script(script);
});

test("staff credentials enforce least privilege, rotation, revocation and merchant isolation",async()=>{
  const db=await createDb(),env=testEnv(db),owner=await createMerchant(db,env),other=await createMerchant(db,env);
  async function call(path,token,method="GET",body){
    return handleRequest(request(path,{token,method,body}),env);
  }
  async function staff(role){
    const r=await call("/v1/merchant/staff",owner.apiKey,"POST",{label:"Test "+role,role});
    assert.equal(r.status,201);return r.json();
  }
  const viewer=await staff("viewer"), analyst=await staff("analyst"), operator=await staff("operator");
  await enableIntake(env);
  assert.equal((await call("/v1/merchant/orders",viewer.apiKey)).status,200);
  assert.equal((await call("/v1/merchant/orders",viewer.apiKey,"POST",{amountAtomic:"1"})).status,403);
  assert.equal((await call("/v1/merchant/staff",viewer.apiKey)).status,403);
  assert.equal((await call("/v1/merchant/accounting/entries",operator.apiKey,"POST",{})).status,403);
  assert.equal((await call("/v1/merchant/accounting/entries",analyst.apiKey,"POST",{})).status,400);
  const order=await handleRequest(request("/v1/merchant/orders",{method:"POST",token:operator.apiKey,idempotencyKey:"staff-order-001",body:{amountAtomic:"100"}}),env);
  assert.equal(order.status,201);
  const wrong=await call("/v1/merchant/staff/"+viewer.staff.id+"/revoke",other.apiKey,"POST");
  assert.equal(wrong.status,404);
  const rotate=await call("/v1/merchant/staff/"+viewer.staff.id+"/rotate",owner.apiKey,"POST");
  assert.equal(rotate.status,200);const fresh=(await rotate.json()).apiKey;
  assert.equal((await call("/v1/merchant/orders",viewer.apiKey)).status,401);
  assert.equal((await call("/v1/merchant/orders",fresh)).status,200);
  assert.equal((await call("/v1/merchant/staff/"+viewer.staff.id+"/revoke",owner.apiKey,"POST")).status,200);
  assert.equal((await call("/v1/merchant/orders",fresh)).status,401);
  const list=await (await call("/v1/merchant/staff",owner.apiKey)).json();
  assert.equal(list.staff.length,3);assert.equal(JSON.stringify(list).includes("apiKey"),false);
  assert.equal(db.db.prepare("SELECT COUNT(*) AS n FROM ajopeso_merchant_staff_audit").get().n,5);
});

test("scoped dispatcher credential cannot access operations or merchant routes",async()=>{
  const db=await createDb(),env=testEnv(db);
  const dispatchKey=createHmac("sha256",OPS).update("ajolopeso-webhook-dispatch-v1").digest("base64url");
  assert.equal((await handleRequest(request("/v1/automation/webhooks/dispatch",{method:"POST",token:OPS}),env)).status,401);
  const ok=await handleRequest(request("/v1/automation/webhooks/dispatch",{method:"POST",token:dispatchKey}),env);
  assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{delivered:0,failed:0,claimed:0});
  assert.equal((await handleRequest(request("/v1/operations/payment-intake",{token:dispatchKey}),env)).status,401);
  assert.equal((await handleRequest(request("/v1/merchant/orders",{token:dispatchKey}),env)).status,401);
});

test("backup restores commercial orders and rejects a mismatched shared registry", async () => {
  const db = await createDb(), env = testEnv(db);
  const hash = "0x" + "ab".repeat(32), payer = "0x" + "22".repeat(20);
  db.db.exec("INSERT INTO production_payment_control VALUES (1,1,'2026-12-17T00:00:00Z')");
  db.db.prepare(`INSERT INTO production_payment_orders
    (id,idempotency_hash,request_hash,order_hash,reference,recipient,amount_atomic,created_at,expires_at,status)
    VALUES (?,?,?,?,?,?,?, ?,?,'pending')`).run("prod-1","a".repeat(64),"b".repeat(64),"c".repeat(64),
      "pilot",RECIPIENT,"1000000","2026-12-17T00:00:00Z","2026-12-18T00:00:00Z");
  db.db.prepare("UPDATE production_payment_orders SET status='confirmed',transaction_hash=?,payer=?,block_number='123',confirmed_at='2026-12-17T00:01:00Z' WHERE id='prod-1'").run(hash,payer);
  const create = async () => {
    const response = await handleRequest(request("/v1/operations/backups", {method:"POST",token:OPS}),env);
    assert.equal(response.status,201);
    const result = await response.json();
    const download = await handleRequest(request("/v1/operations/backups/download?key="+encodeURIComponent(result.objectKey),{token:OPS}),env);
    return {result, encrypted:await download.text()};
  };
  try {
    const first = await create();
    const restored = await restoreBackup(first.encrypted,env.BACKUP_ENCRYPTION_KEY);
    assert.equal(restored.productionCoverage,true);
    assert.equal(restored.integrity.sharedRegistry,true);
    assert.equal(restored.atomicBaselineVerified,true);
    assert.equal(restored.currentCommercialCoverage,true);
    // Re-encrypt deliberately incomplete test snapshots with a valid test key.
    // Authentication alone cannot detect a producer omitting a whole table.
    const omitTable = (name) => {
      const envelope = JSON.parse(first.encrypted);
      const key = Buffer.from(env.BACKUP_ENCRYPTION_KEY,"base64url");
      const bytes = Buffer.from(envelope.ciphertext,"base64url");
      const decipher = createDecipheriv("aes-256-gcm",key,Buffer.from(envelope.iv,"base64url"));
      decipher.setAuthTag(bytes.subarray(-16));
      const snapshot = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(0,-16)),decipher.final()]).toString());
      delete snapshot.tables[name];
      const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm",key,iv);
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(snapshot)),cipher.final(),cipher.getAuthTag()]);
      return JSON.stringify({...envelope,iv:iv.toString("base64url"),ciphertext:encrypted.toString("base64url")});
    };
    await assert.rejects(restoreBackup(omitTable("ajopeso_merchant_staff"),env.BACKUP_ENCRYPTION_KEY),/incomplete_atomic_backup/);
    await assert.rejects(restoreBackup(omitTable("ajopeso_refund_requests"),env.BACKUP_ENCRYPTION_KEY),/incomplete_atomic_backup/);
    await assert.rejects(restoreBackup(omitTable("ajopeso_router_scan_issues"),env.BACKUP_ENCRYPTION_KEY),/partial_router_backup/);
    const older = await restoreBackup(omitTable("ajopeso_order_context"),env.BACKUP_ENCRYPTION_KEY);
    assert.equal(older.currentCommercialCoverage,false);
    assert.equal(older.capturedOptionalTables.includes("ajopeso_order_context"),false);


    assert.equal(restored.rowCounts.production_payment_orders,1);
    assert.equal(restored.rowCounts.base_transaction_registry,1);
    db.db.prepare("DELETE FROM base_transaction_registry WHERE transaction_hash=?").run(hash);
    const broken = await create();
    await assert.rejects(restoreBackup(broken.encrypted,env.BACKUP_ENCRYPTION_KEY),/inconsistent_shared_claims/);
  } finally { db.db.close(); }
});

test("order context is public, immutable and included in idempotency", async () => {
  const db = await createDb(), env = testEnv(db);
  try {
    const merchant = await createMerchant(db, env);
    await enableIntake(env);
    const create = (description, key = "context-order-001") => handleRequest(request("/v1/merchant/orders", {
      method: "POST", token: merchant.apiKey, idempotencyKey: key,
      body: { amountAtomic: "123456", ...(description === undefined ? {} : { description }) },
    }), env);
    const created = await create("  Pedido de café  ");
    assert.equal(created.status, 201, await created.clone().text());
    const order = await created.json();
    assert.equal(order.merchantName, "Test shop");
    assert.equal(order.description, "Pedido de café");
    assert.equal((await create("Pedido de café")).status, 200);
    assert.equal((await create("Otro pedido")).status, 409);
    for (const value of ["", "x".repeat(161), "line\nbreak", 123, {}]) {
      assert.equal((await create(value, "context-invalid-001")).status, 400);
    }
    db.db.prepare("UPDATE ajopeso_merchants SET name=? WHERE id=?").run("New shop name", merchant.merchant.id);
    const publicResponse = await handleRequest(request("/v1/public/orders/" + order.id, { token: order.customerToken }), env);
    assert.equal(publicResponse.status, 200, await publicResponse.clone().text());
    const publicOrder = await publicResponse.json();
    assert.equal(publicOrder.merchantName, "Test shop");
    assert.equal(publicOrder.description, "Pedido de café");
    const listed = await handleRequest(request("/v1/merchant/orders", { token: merchant.apiKey }), env);
    assert.equal((await listed.json()).orders[0].description, "Pedido de café");
    const without = await create(undefined, "context-order-002");
    assert.equal((await without.json()).description, null);
  } finally { db.db.close(); }
});

test("public payment state distinguishes pending, submitted, expired and cancelled orders", async () => {
  const db = await createDb(), env = testEnv(db);
  try {
    const merchant = await createMerchant(db, env);
    await enableIntake(env);
    const response = await handleRequest(request("/v1/merchant/orders", { method: "POST", token: merchant.apiKey,
      idempotencyKey: "state-order-0001", body: { amountAtomic: "10000" } }), env);
    const order = await response.json();
    assert.equal(order.paymentState, "pending");
    const read = async () => (await (await handleRequest(request("/v1/public/orders/" + order.id, { token: order.customerToken }), env)).json());
    db.db.prepare("UPDATE ajopeso_orders SET submitted_transaction_hash=?,expires_at=? WHERE id=?")
      .run(TX_HASH, "2000-01-01T00:00:00.000Z", order.id);
    const reviewing = await read();
    assert.equal(reviewing.status, "expired");
    assert.equal(reviewing.paymentState, "in_review", "a submitted transfer still needs review after expiry");
    db.db.prepare("UPDATE ajopeso_orders SET submitted_transaction_hash=NULL WHERE id=?").run(order.id);
    assert.equal((await read()).paymentState, "expired");
    db.db.prepare("UPDATE ajopeso_orders SET status='cancelled' WHERE id=?").run(order.id);
    assert.equal((await read()).paymentState, "cancelled");
    assert.equal((await handleRequest(request("/v1/public/orders/" + order.id, { token: "x".repeat(40) }), env)).status, 404);
  } finally { db.db.close(); }
});


test("payment-state filters and exports agree across review, expiry and refunds", async () => {
  const db = await createDb(), env = testEnv(db);
  try {
    const merchant = await createMerchant(db, env), other = await createMerchant(db, env);
    await enableIntake(env);
    async function create(key, token = merchant.apiKey) {
      const r = await handleRequest(request("/v1/merchant/orders", { method: "POST", token,
        idempotencyKey: "filter-order-" + key, body: { amountAtomic: "10000" } }), env);
      assert.equal(r.status, 201, await r.clone().text());
      return (await r.json()).id;
    }
    const ids = {};
    for (const state of ["pending", "in_review", "expired", "cancelled", "confirmed", "refund_requested", "refunded"]) {
      ids[state] = await create(state);
    }
    const outsider = await create("other", other.apiKey);
    const update = db.db.prepare("UPDATE ajopeso_orders SET status=?,submitted_transaction_hash=?,expires_at=?,transaction_hash=?,payer_address=?,confirmed_block=? WHERE id=?");
    const past = "2000-01-01T00:00:00.000Z", future = "2099-01-01T00:00:00.000Z";
    update.run("pending", TX_HASH, past, null, null, null, ids.in_review);
    update.run("pending", null, past, null, null, null, ids.expired);
    update.run("cancelled", null, future, null, null, null, ids.cancelled);
    for (const state of ["confirmed", "refund_requested", "refunded"]) {
      update.run("confirmed", null, future, "0x" + (state === "confirmed" ? "11" : state === "refund_requested" ? "22" : "33").repeat(32),
        PAYER, "100", ids[state]);
    }
    for (const state of ["refund_requested", "refunded"]) {
      const r = await handleRequest(request("/v1/merchant/refunds", { method: "POST", token: merchant.apiKey,
        body: { orderId: ids[state] } }), env);
      assert.equal(r.status, 201, await r.clone().text());
    }
    db.db.prepare("UPDATE ajopeso_refund_requests SET status='confirmed',transaction_hash=? WHERE order_id=?")
      .run("0x" + "44".repeat(32), ids.refunded);
    for (const [state, id] of Object.entries(ids)) {
      // Each iteration tests export content in a fresh rate-limit window.
      db.db.exec("DELETE FROM ajopeso_rate_limits");
      const query = "?paymentState=" + state;
      const list = await (await handleRequest(request("/v1/merchant/orders" + query, { token: merchant.apiKey }), env)).json();
      assert.equal(list.total, 1, state);
      assert.equal(list.orders[0].id, id);
      assert.equal(list.orders[0].paymentState, state);
      assert.notEqual(list.orders[0].id, outsider);
      const exported = await (await handleRequest(request("/v1/merchant/orders/export.json" + query, { token: merchant.apiKey }), env)).json();
      assert.equal(exported.orders[0].paymentState, state);
      const csv = await (await handleRequest(request("/v1/merchant/orders/export.csv" + query, { token: merchant.apiKey }), env)).text();
      assert.match(csv, /payment_state,refund_transaction_hash/);
      assert.ok(csv.includes('"' + state + '"'));
      if (state === "refunded") assert.ok(csv.includes("0x" + "44".repeat(32)));
      else assert.ok(!csv.includes("0x" + "44".repeat(32)));
    }
    const invalid = await handleRequest(request("/v1/merchant/orders?paymentState=unknown", { token: merchant.apiKey }), env);
    assert.equal(invalid.status, 400);
    const legacy = await (await handleRequest(request("/v1/merchant/orders?status=confirmed", { token: merchant.apiKey }), env)).json();
    assert.equal(legacy.total, 3, "legacy order status still includes refunds");
  } finally { db.db.close(); }
});
