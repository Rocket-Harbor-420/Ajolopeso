import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPostgresStore } from "./postgres-store.js";
import { rotateMerchantApiKey } from "./merchant-api-key-rotation.js";
import { createMerchantAccessKey, listMerchantAccessKeys, revokeMerchantAccessKey } from "./merchant-access-keys-store.js";

test("merchant API-key rotation is atomic, revokes sessions, and records no key material", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8"));
    const migration = await readFile(new URL("../schema/merchant-api-key-rotation-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const accessKeysMigration = await readFile(new URL("../schema/merchant-access-keys-migration.sql", import.meta.url), "utf8");
    await db.exec(accessKeysMigration);
    await db.exec(accessKeysMigration);
    const pool = {
      query: (...args) => db.query(...args),
      connect: async () => ({ query: (...args) => db.query(...args), release() {} }),
    };
    const merchantId = "merchant-key-rotation-test";
    await db.query(
      `INSERT INTO ajolopeso.merchants (id, name, api_key_sha256, chain_id, token_address, recipient)
       VALUES ($1, 'Key rotation test', $2, 421614, $3, $4)`,
      [merchantId, "a".repeat(64), "0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"],
    );
    const sessionId = "f0b4a674-dbc1-4c31-a017-1e68c682e42d";
    await db.query("INSERT INTO ajolopeso.merchant_sessions (id, merchant_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [sessionId, merchantId]);
    const newHash = "b".repeat(64);
    assert.deepEqual(await rotateMerchantApiKey(pool, { merchantId, apiKeyHash: newHash }), { found: true, revokedSessions: 1 });
    assert.deepEqual(await rotateMerchantApiKey(pool, { merchantId: "missing-merchant", apiKeyHash: "c".repeat(64) }), { found: false, revokedSessions: 0 });
    const key = await db.query("SELECT api_key_sha256 FROM ajolopeso.merchants WHERE id = $1", [merchantId]);
    assert.equal(key.rows[0].api_key_sha256, newHash);
    const store = createPostgresStore(pool);
    assert.equal(await store.findMerchantByApiKeyHash("a".repeat(64)), null);
    assert.equal((await store.findMerchantByApiKeyHash(newHash)).id, merchantId);
    const session = await db.query("SELECT revoked_at FROM ajolopeso.merchant_sessions WHERE id = $1", [sessionId]);
    assert.ok(session.rows[0].revoked_at);
    const audit = await db.query("SELECT action, revoked_sessions FROM ajolopeso.merchant_api_key_audit WHERE merchant_id = $1", [merchantId]);
    assert.deepEqual(audit.rows, [{ action: "rotated", revoked_sessions: 1 }]);
  } finally {
    await db.close();
  }
});

test("global payment pause migration is idempotent, persisted and audited", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8"));
    const migration = await readFile(new URL("../schema/merchant-global-payment-pause-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const pool = {
      query: (...args) => db.query(...args),
      connect: async () => ({ query: (...args) => db.query(...args), release() {} }),
    };
    const store = createPostgresStore(pool);
    assert.equal(await store.getPaymentIntakePaused({ defaultPaused: true }), true);
    assert.equal(await store.getPaymentIntakePaused({ defaultPaused: false }), true);
    assert.equal((await store.setPaymentIntakePaused({ paused: false, actor: "operations-bearer" })).paused, false);
    assert.equal(await store.getPaymentIntakePaused({ defaultPaused: true }), false);
    assert.equal((await store.setPaymentIntakePaused({ paused: true, actor: "operations-bearer" })).paused, true);
    const audit = await db.query("SELECT paused, actor FROM ajolopeso.global_payment_control_audit ORDER BY changed_at, id");
    assert.deepEqual(audit.rows.map((row) => [row.paused, row.actor]), [
      [false, "operations-bearer"],
      [true, "operations-bearer"],
    ]);
  } finally {
    await db.close();
  }
});

test("merchant API rate-limit migration is idempotent and limits persist by merchant and window", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8"));
    const migration = await readFile(new URL("../schema/merchant-api-rate-limits-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const pool = {
      query: (...args) => db.query(...args),
      connect: async () => ({ query: (...args) => db.query(...args), release() {} }),
    };
    await db.query(
      `INSERT INTO ajolopeso.merchants (id, name, api_key_sha256, chain_id, token_address, recipient)
       VALUES ('rate-limit-shop', 'Rate limit shop', $1, 421614, $2, $3)`,
      ["a".repeat(64), "0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"],
    );
    const store = createPostgresStore(pool);
    const firstWindow = 1_800_000_000_000;
    assert.deepEqual(await store.consumeMerchantRateLimit({ merchantId: "rate-limit-shop", scope: "orders_read", limit: 2, windowSeconds: 60, now: firstWindow }), { allowed: true, retryAfterSeconds: 60 });
    assert.deepEqual(await store.consumeMerchantRateLimit({ merchantId: "rate-limit-shop", scope: "orders_read", limit: 2, windowSeconds: 60, now: firstWindow + 1000 }), { allowed: true, retryAfterSeconds: 59 });
    assert.deepEqual(await store.consumeMerchantRateLimit({ merchantId: "rate-limit-shop", scope: "orders_read", limit: 2, windowSeconds: 60, now: firstWindow + 2000 }), { allowed: false, retryAfterSeconds: 58 });
    assert.deepEqual(await store.consumeMerchantRateLimit({ merchantId: "rate-limit-shop", scope: "orders_create", limit: 1, windowSeconds: 60, now: firstWindow + 2000 }), { allowed: true, retryAfterSeconds: 58 });
    assert.deepEqual(await store.consumeMerchantRateLimit({ merchantId: "rate-limit-shop", scope: "orders_read", limit: 2, windowSeconds: 60, now: firstWindow + 60_000 }), { allowed: true, retryAfterSeconds: 60 });
  } finally {
    await db.close();
  }
});

test("merchant access-key migration supports role-scoped sessions and individual key revocation", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../schema/merchant-session-management-migration.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../schema/merchant-api-key-rotation-migration.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../schema/merchant-session-management-migration.sql", import.meta.url), "utf8"));
    const migration = await readFile(new URL("../schema/merchant-access-keys-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const pool = {
      query: (...args) => db.query(...args),
      connect: async () => ({ query: (...args) => db.query(...args), release() {} }),
    };
    const merchantId = "merchant-role-test";
    const keyId = "a0b4a674-dbc1-4c31-a017-1e68c682e42d";
    const sessionId = "b0b4a674-dbc1-4c31-a017-1e68c682e42d";
    const keyHash = "d".repeat(64);
    await db.query(
      `INSERT INTO ajolopeso.merchants (id, name, api_key_sha256, chain_id, token_address, recipient)
       VALUES ($1, 'Role test', $2, 421614, $3, $4)`,
      [merchantId, "e".repeat(64), "0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"],
    );
    const created = await createMerchantAccessKey(pool, { id: keyId, merchantId, label: "cashier", apiKeyHash: keyHash, role: "finance" });
    assert.deepEqual(created, { id: keyId, merchantId, label: "cashier", role: "finance", created: true });
    const listed = await listMerchantAccessKeys(pool, { merchantId });
    assert.deepEqual(listed.accessKeys.map(({ id, label, role }) => ({ id, label, role })), [{ id: keyId, label: "cashier", role: "finance" }]);
    const store = createPostgresStore(pool);
    const principal = await store.findMerchantByApiKeyHash(keyHash);
    assert.equal(principal.accessRole, "finance");
    assert.equal(principal.accessKeyId, keyId);
    await store.createMerchantSession({ id: sessionId, merchantId, accessRole: principal.accessRole, accessKeyId: principal.accessKeyId, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    assert.equal((await store.findActiveMerchantSession({ id: sessionId, merchantId })).accessRole, "finance");
    assert.deepEqual(await revokeMerchantAccessKey(pool, { merchantId, keyId }), { found: true, revokedSessions: 1 });
    assert.equal(await store.findMerchantByApiKeyHash(keyHash), null);
    assert.equal(await store.findActiveMerchantSession({ id: sessionId, merchantId }), null);
    const legacyOwner = await store.findMerchantByApiKeyHash("e".repeat(64));
    assert.equal(legacyOwner.accessRole, "owner");
    const audit = await db.query("SELECT action, label, role FROM ajolopeso.merchant_access_key_audit WHERE merchant_id = $1 ORDER BY action", [merchantId]);
    assert.deepEqual(audit.rows, [
      { action: "created", label: "cashier", role: "finance" },
      { action: "revoked", label: "cashier", role: "finance" },
    ]);
    await store.revokeAllMerchantSessions({ merchantId });
    assert.deepEqual(await rotateMerchantApiKey(pool, { merchantId, apiKeyHash: "f".repeat(64) }), { found: true, revokedSessions: 0 });
    const securityAudit = await store.listMerchantSecurityAudit({ merchantId, limit: 10, offset: 0 });
    assert.equal(securityAudit.total, 5);
    assert.deepEqual(securityAudit.events.map(({ category, action }) => `${category}:${action}`).sort(), ["access_key:created", "access_key:revoked", "api_key:rotated", "session:created", "session:revoked_all"]);
    assert.equal(Object.hasOwn(securityAudit.events[0], "apiKey"), false);
  } finally {
    await db.close();
  }
});

test("merchant session migration is additive and idempotent", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA ajolopeso; CREATE TABLE ajolopeso.merchants (id text PRIMARY KEY);`);
    const migration = await readFile(new URL("../schema/merchant-session-management-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const tables = await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'ajolopeso' ORDER BY table_name`);
    assert.deepEqual(tables.rows.map((row) => row.table_name), ["merchant_session_audit", "merchant_sessions", "merchants"]);
    const indexes = await db.query(`SELECT indexname FROM pg_indexes WHERE schemaname = 'ajolopeso' AND indexname IN ('merchant_session_audit_merchant_idx', 'merchant_sessions_active_idx') ORDER BY indexname`);
    assert.deepEqual(indexes.rows.map((row) => row.indexname), ["merchant_session_audit_merchant_idx", "merchant_sessions_active_idx"]);
  } finally {
    await db.close();
  }
});

test("merchant refunds migration adds the payer and refund ledger idempotently", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA ajolopeso; CREATE TABLE ajolopeso.merchants (id text PRIMARY KEY); CREATE TABLE ajolopeso.orders (id text PRIMARY KEY);`);
    const migration = await readFile(new URL("../schema/merchant-refunds-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const columns = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'ajolopeso' AND table_name = 'orders' AND column_name = 'payer_address'`);
    assert.equal(columns.rows.length, 1);
    const refunds = await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'ajolopeso' AND table_name = 'merchant_refunds'`);
    assert.equal(refunds.rows.length, 1);
  } finally {
    await db.close();
  }
});

test("PostgreSQL cancellation is conditional, idempotent, and refuses submitted payments", async () => {
  const db = new PGlite();
  try {
    const schema = await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8");
    await db.exec(schema);
    const pool = {
      query: (...args) => db.query(...args),
      connect: async () => ({ query: (...args) => db.query(...args), release() {} }),
    };
    const store = createPostgresStore(pool);
    const merchantId = "merchant-cancel-test";
    const token = "0x1111111111111111111111111111111111111111";
    const recipient = "0x2222222222222222222222222222222222222222";
    await store.createMerchant({
      id: merchantId,
      name: "Cancellation test",
      apiKeyHash: "a".repeat(64),
      chainId: 421614,
      tokenAddress: token,
      recipient,
      allowedOrigins: [],
    });
    const browserSessionId = "f0b4a674-dbc1-4c31-a017-1e68c682e42d";
    await store.createMerchantSession({ id: browserSessionId, merchantId, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    assert.equal((await store.findActiveMerchantSession({ id: browserSessionId, merchantId })).sessionId, browserSessionId);
    assert.equal(await store.revokeMerchantSession({ sessionId: browserSessionId, merchantId }), true);
    assert.equal(await store.findActiveMerchantSession({ id: browserSessionId, merchantId }), null);
    const remainingSessionId = "f1b4a674-dbc1-4c31-a017-1e68c682e42d";
    await store.createMerchantSession({ id: remainingSessionId, merchantId, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    assert.equal(await store.revokeAllMerchantSessions({ merchantId }), 1);
    const sessionAudit = await db.query("SELECT action FROM ajolopeso.merchant_session_audit ORDER BY created_at, action");
    assert.deepEqual(sessionAudit.rows.map((row) => row.action).sort(), ["created", "created", "revoked", "revoked_all"]);
    assert.equal(await store.findActiveMerchantSession({ id: remainingSessionId, merchantId }), null);
    const insert = async ({ id, submittedTransactionHash = null, expiresAt = new Date(Date.now() + 60 * 60_000).toISOString() }) => db.query(
      `INSERT INTO ajolopeso.orders
         (id, merchant_id, status, chain_id, token_address, recipient, amount_atomic,
          order_nonce, order_hash, customer_token_sha256, idempotency_key, request_digest,
          expires_at, submitted_transaction_hash)
       VALUES ($1, $2, 'pending', 421614, $3, $4, 100, 1, $5, $6, $7, $8,
               $9::timestamptz, $10)`,
      [id, merchantId, token, recipient, `0x${"a".repeat(64)}`, "b".repeat(64), `cancel-${id}`, "c".repeat(64), expiresAt, submittedTransactionHash],
    );

    const cancellableId = "d0b4a674-dbc1-4c31-a017-1e68c682e42d";
    await insert({ id: cancellableId });
    const first = await store.cancelPendingOrder({ merchantId, orderId: cancellableId });
    assert.equal(first.changed, true);
    assert.equal(first.order.status, "cancelled");
    const replay = await store.cancelPendingOrder({ merchantId, orderId: cancellableId });
    assert.equal(replay.changed, false);
    assert.equal(replay.order.status, "cancelled");
    const createdFrom = new Date(Date.now() - 60_000).toISOString();
    const filtered = await store.listMerchantOrders({
      merchantId,
      limit: 10,
      offset: 0,
      filters: { status: "cancelled", orderId: cancellableId, from: createdFrom, to: new Date(Date.now() + 60_000).toISOString() },
    });
    assert.equal(filtered.total, 1);
    assert.equal(filtered.orders[0].id, cancellableId);

    const submittedId = "e0b4a674-dbc1-4c31-a017-1e68c682e42d";
    const submittedHash = `0x${"f".repeat(64)}`;
    await insert({ id: submittedId, submittedTransactionHash: submittedHash });
    const refused = await store.cancelPendingOrder({ merchantId, orderId: submittedId });
    assert.equal(refused.changed, false);
    assert.equal(refused.order.status, "pending");
    assert.ok(refused.order.submittedTransactionHash);

    const finalityWaitId = "e1b4a674-dbc1-4c31-a017-1e68c682e42d";
    const finalityWaitHash = `0x${"9".repeat(64)}`;
    await insert({ id: finalityWaitId, submittedTransactionHash: finalityWaitHash, expiresAt: new Date(Date.now() - 60_000).toISOString() });
    await store.expireOrder(finalityWaitId);
    assert.equal((await store.getOrder(finalityWaitId)).status, "pending", "an on-time submitted transaction survives order TTL while finality is pending");
    assert.equal(await store.recordPendingTransaction({ orderId: finalityWaitId, transactionHash: finalityWaitHash }), true);
    assert.equal(await store.claimTransactionAndConfirm({
      orderId: finalityWaitId,
      transactionHash: finalityWaitHash,
      blockNumber: "456",
      payer: "0x3333333333333333333333333333333333333333",
    }), true);
    assert.equal((await store.getOrder(finalityWaitId)).status, "confirmed");

    const endpointId = "a0b4a674-dbc1-4c31-a017-1e68c682e42d";
    await db.query(
      `INSERT INTO ajolopeso.webhook_endpoints (id, merchant_id, url, signing_secret_ciphertext, event_types)
       VALUES ($1, $2, 'https://merchant.example/webhook', 'v1:ciphertext', ARRAY['order.confirmed']::text[])`,
      [endpointId, merchantId],
    );
    const actualPayer = "0x3333333333333333333333333333333333333333";
    assert.equal(await store.claimTransactionAndConfirm({ orderId: submittedId, transactionHash: submittedHash, blockNumber: "123", payer: actualPayer }), true);
    assert.equal((await store.getOrder(submittedId)).payer, actualPayer);
    let due = await store.claimDueWebhookDeliveries({ workerId: "b0b4a674-dbc1-4c31-a017-1e68c682e42d", limit: 5, leaseSeconds: 30 });
    assert.equal(due.length, 1);
    assert.equal(due[0].event_type, "order.confirmed");
    assert.equal(due[0].payload.data.orderId, submittedId);
    assert.equal(due[0].payload.data.transactionHash, submittedHash);
    const retry = await store.failWebhookDelivery({ deliveryId: due[0].id, workerId: "b0b4a674-dbc1-4c31-a017-1e68c682e42d", httpStatus: 503, errorCode: "http_503", retryDelaySeconds: 1, maxAttempts: 10 });
    assert.equal(retry.status, "pending");
    await db.query("UPDATE ajolopeso.webhook_deliveries SET next_attempt_at = now() WHERE id = $1", [due[0].id]);
    due = await store.claimDueWebhookDeliveries({ workerId: "b0b4a674-dbc1-4c31-a017-1e68c682e42d", limit: 5, leaseSeconds: 30 });
    assert.equal(due.length, 1);
    assert.equal(await store.completeWebhookDelivery({ deliveryId: due[0].id, workerId: "b0b4a674-dbc1-4c31-a017-1e68c682e42d", httpStatus: 204 }), true);
    const deliveryStatus = await db.query("SELECT status, attempts FROM ajolopeso.webhook_deliveries WHERE id = $1", [due[0].id]);
    assert.equal(deliveryStatus.rows[0].status, "delivered");
    assert.equal(deliveryStatus.rows[0].attempts, 1);

    const history = await store.listMerchantWebhookDeliveries({ merchantId, endpointId, limit: 10, offset: 0, status: "delivered" });
    assert.equal(history.endpoint.active, true);
    assert.equal(history.total, 1);
    assert.equal(history.deliveries[0].id, due[0].id);
    assert.equal(Object.hasOwn(history.deliveries[0], "payload"), false);

    await db.query("UPDATE ajolopeso.webhook_deliveries SET status = 'dead', last_error_code = 'http_503' WHERE id = $1", [due[0].id]);
    const manualRetry = await store.retryMerchantWebhookDelivery({ merchantId, endpointId, deliveryId: due[0].id });
    assert.deepEqual(manualRetry, { found: true, retryable: true, status: "pending", manualRetries: 1 });
    const audit = await db.query("SELECT action FROM ajolopeso.webhook_endpoint_audit WHERE endpoint_id = $1", [endpointId]);
    assert.deepEqual(audit.rows.map((row) => row.action), ["retry_requested"]);

    const stopped = await store.deactivateMerchantWebhookEndpoint({ merchantId, endpointId });
    assert.equal(stopped.active, false);
    assert.equal(stopped.changed, true);
    assert.equal(stopped.stoppedDeliveries, 1);
    const afterDeactivate = await store.retryMerchantWebhookDelivery({ merchantId, endpointId, deliveryId: due[0].id });
    assert.deepEqual(afterDeactivate, { found: true, retryable: false, reason: "endpoint_inactive" });
    const endpointList = await store.listMerchantWebhookEndpoints({ merchantId });
    assert.equal(endpointList[0].active, false);
    assert.ok(endpointList[0].deactivated_at);
    const auditAfterDeactivate = await db.query("SELECT action FROM ajolopeso.webhook_endpoint_audit WHERE endpoint_id = $1 ORDER BY created_at, action", [endpointId]);
    assert.deepEqual(auditAfterDeactivate.rows.map((row) => row.action).sort(), ["deactivated", "retry_requested"]);

    const refundId = "a1b4a674-dbc1-4c31-a017-1e68c682e42d";
    const refundIntent = await store.createMerchantRefundIntent({
      id: refundId,
      merchantId,
      orderId: submittedId,
      amountAtomic: "60",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    assert.equal(refundIntent.ok, true);
    assert.equal(refundIntent.refund.recipient, actualPayer);
    const exceedingIntent = await store.createMerchantRefundIntent({
      id: "a2b4a674-dbc1-4c31-a017-1e68c682e42d",
      merchantId,
      orderId: submittedId,
      amountAtomic: "50",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    assert.deepEqual(exceedingIntent, { ok: false, reason: "refund_exceeds_remaining_amount" });
    const refundHash = `0x${"e".repeat(64)}`;
    assert.equal(await store.recordPendingMerchantRefundTransaction({ merchantId, refundId, transactionHash: refundHash }), true);
    assert.equal(await store.recordPendingMerchantRefundTransaction({ merchantId, refundId, transactionHash: `0x${"c".repeat(64)}` }), false);
    const confirmedRefund = await store.confirmMerchantRefund({ merchantId, refundId, transactionHash: refundHash, senderAddress: "0x4444444444444444444444444444444444444444", blockNumber: "456" });
    assert.deepEqual(confirmedRefund, { found: true, confirmed: true, replayed: false });
    const refundHistory = await store.listMerchantRefunds({ merchantId, orderId: submittedId });
    assert.equal(refundHistory.length, 1);
    assert.equal(refundHistory[0].status, "confirmed");
    assert.equal(refundHistory[0].amountAtomic, "60");
    assert.equal(refundHistory[0].senderAddress, "0x4444444444444444444444444444444444444444");
    const remainingIntent = await store.createMerchantRefundIntent({
      id: "a3b4a674-dbc1-4c31-a017-1e68c682e42d",
      merchantId,
      orderId: submittedId,
      amountAtomic: "40",
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    assert.equal(remainingIntent.ok, true);
    assert.equal(await store.cancelMerchantRefundIntent({ merchantId, refundId: remainingIntent.refund.id }), true);
    assert.equal((await store.getMerchantRefund({ merchantId, refundId: remainingIntent.refund.id })).status, "cancelled");

    const expiredId = "b0b4a674-dbc1-4c31-a017-1e68c682e42d";
    const expiredHash = `0x${"7".repeat(64)}`;
    await insert({ id: expiredId, expiresAt: new Date(Date.now() - 60_000).toISOString() });
    await store.expireOrder(expiredId);
    const claim = { orderId: expiredId, transactionHash: expiredHash, blockNumber: "123", payer: actualPayer };
    assert.equal(await store.claimTransactionAndConfirm(claim), false);
    // The verifier supplies allowExpired only after validating the production receipt's time window.
    assert.equal(await store.claimTransactionAndConfirm({ ...claim, allowExpired: true }), true);
    assert.equal((await store.getOrder(expiredId)).status, "confirmed");
    assert.equal(await store.claimTransactionAndConfirm({ ...claim, transactionHash: `0x${"8".repeat(64)}`, orderId: cancellableId, allowExpired: true }), false);
  } finally {
    await db.close();
  }
});
