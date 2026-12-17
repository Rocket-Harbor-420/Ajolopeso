import { createMerchantAccessKey, listMerchantAccessKeys, revokeMerchantAccessKey } from "./merchant-access-keys-store.js";

function mapMerchant(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    chainId: row.chain_id,
    tokenAddress: row.token_address,
    tokenSymbol: row.token_symbol || null,
    tokenDecimals: row.token_decimals == null ? null : Number(row.token_decimals),
    recipient: row.recipient,
    recipientVerifiedAddress: row.recipient_verified_address || null,
    recipientVerifiedAt: row.recipient_verified_at ? new Date(row.recipient_verified_at).toISOString() : null,
    allowedOrigins: row.allowed_origins || [],
    disabledAt: row.disabled_at ? new Date(row.disabled_at).toISOString() : null,
    accessRole: row.access_role || row.api_role || "owner",
    accessKeyId: row.access_key_id || null,
  };
}

function mapOrder(row) {
  if (!row) return null;
  return {
    id: row.id,
    merchantId: row.merchant_id,
    status: row.status,
    chainId: row.chain_id,
    tokenAddress: row.token_address,
    tokenSymbol: row.token_symbol || null,
    tokenDecimals: row.token_decimals == null ? null : Number(row.token_decimals),
    recipient: row.recipient,
    amountAtomic: String(row.amount_atomic),
    orderNonce: String(row.order_nonce),
    orderHash: row.order_hash,
    expectedPayer: row.expected_payer,
    payer: row.payer_address || row.expected_payer,
    expiresAt: new Date(row.expires_at).toISOString(),
    transactionHash: row.transaction_hash,
    submittedTransactionHash: row.submitted_transaction_hash,
    confirmedBlock: row.confirmed_block == null ? null : String(row.confirmed_block),
    paymentMethod: row.payment_method || "direct",
    routerAddress: row.router_address || null,
    routerRuntimeSha256: row.router_runtime_sha256 || null,
    requestDigest: row.request_digest,
    customerTokenHash: row.customer_token_sha256,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

function mapFulfillmentGrant(row) {
  if (!row) return null;
  return {
    id: row.id,
    merchantId: row.merchant_id,
    orderId: row.order_id,
    transactionHash: row.transaction_hash,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapMerchantRefund(row) {
  if (!row) return null;
  return {
    id: row.id,
    merchantId: row.merchant_id,
    orderId: row.order_id,
    status: row.status,
    chainId: row.chain_id,
    tokenAddress: row.token_address,
    recipient: row.recipient,
    amountAtomic: String(row.amount_atomic),
    submittedTransactionHash: row.submitted_transaction_hash,
    transactionHash: row.transaction_hash,
    senderAddress: row.sender_address,
    blockNumber: row.block_number == null ? null : String(row.block_number),
    resolutionCode: row.resolution_code || null,
    expiresAt: new Date(row.expires_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(),
    confirmedAt: row.confirmed_at ? new Date(row.confirmed_at).toISOString() : null,
  };
}

function isUniqueViolation(error) {
  return error?.code === "23505";
}

/** PostgreSQL adapter. `pool` is a node-postgres Pool or compatible driver. */
export function createPostgresStore(pool) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with query() and connect() is required.");
  }

  return {
    async createMerchantAccessKey(input) { return createMerchantAccessKey(pool, input); },
    async listMerchantAccessKeys(input) { return listMerchantAccessKeys(pool, input); },
    async revokeMerchantAccessKey(input) { return revokeMerchantAccessKey(pool, input); },
    async consumeMerchantRateLimit({ merchantId, scope, limit, windowSeconds, now = Date.now() }) {
      if (typeof merchantId !== "string" || typeof scope !== "string" || !Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowSeconds) || windowSeconds < 1) {
        throw new TypeError("Invalid merchant rate-limit request.");
      }
      const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds;
      const result = await pool.query(
        `INSERT INTO ajolopeso.merchant_api_rate_limits (merchant_id, scope, window_start, hits, updated_at)
         VALUES ($1, $2, $3, 1, now())
         ON CONFLICT (merchant_id, scope) DO UPDATE
           SET window_start = EXCLUDED.window_start,
               hits = CASE WHEN ajolopeso.merchant_api_rate_limits.window_start = EXCLUDED.window_start
                           THEN ajolopeso.merchant_api_rate_limits.hits + 1 ELSE 1 END,
               updated_at = now()
         RETURNING hits, window_start`,
        [merchantId, scope, windowStart],
      );
      const hits = Number(result.rows[0]?.hits);
      const storedWindowStart = Number(result.rows[0]?.window_start);
      if (!Number.isSafeInteger(hits) || !Number.isSafeInteger(storedWindowStart)) throw new Error("merchant_rate_limit_storage_invalid");
      const retryAfterSeconds = Math.max(1, storedWindowStart + windowSeconds - Math.floor(now / 1000));
      return { allowed: hits <= limit, retryAfterSeconds };
    },
    async checkDatabase() {
      const result = await pool.query("SELECT 1 AS ready");
      return result.rows[0]?.ready === 1;
    },

    async getPaymentIntakePaused({ defaultPaused = true } = {}) {
      await pool.query(
        `INSERT INTO ajolopeso.global_payment_controls (control_key, paused, updated_by)
         VALUES ('payment_intake_paused', $1, 'runtime-default')
         ON CONFLICT (control_key) DO NOTHING`,
        [Boolean(defaultPaused)],
      );
      const result = await pool.query(
        `SELECT paused FROM ajolopeso.global_payment_controls
          WHERE control_key = 'payment_intake_paused'`,
      );
      if (typeof result.rows[0]?.paused !== "boolean") throw new Error("payment_intake_control_unavailable");
      return result.rows[0].paused;
    },

    async setPaymentIntakePaused({ paused, actor }) {
      if (typeof paused !== "boolean") throw new TypeError("paused must be a boolean.");
      if (typeof actor !== "string" || actor.trim().length < 1 || actor.trim().length > 80) throw new TypeError("actor must be 1–80 characters.");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO ajolopeso.global_payment_controls (control_key, paused, updated_by)
           VALUES ('payment_intake_paused', $1, $2)
           ON CONFLICT (control_key) DO NOTHING`,
          [Boolean(paused), actor.trim()],
        );
        const result = await client.query(
          `UPDATE ajolopeso.global_payment_controls
              SET paused = $1, updated_at = now(), updated_by = $2
            WHERE control_key = 'payment_intake_paused'
            RETURNING paused, updated_at, updated_by`,
          [paused, actor.trim()],
        );
        await client.query(
          `INSERT INTO ajolopeso.global_payment_control_audit (control_key, paused, actor)
           VALUES ('payment_intake_paused', $1, $2)`,
          [paused, actor.trim()],
        );
        await client.query("COMMIT");
        const row = result.rows[0];
        return { paused: row.paused, updatedAt: new Date(row.updated_at).toISOString(), updatedBy: row.updated_by };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally { client.release(); }
    },

    async findMerchantByApiKeyHash(apiKeyHash) {
      const accessKey = await pool.query(
        `SELECT m.id, m.name, m.chain_id, m.token_address, m.recipient, m.recipient_verified_address, m.recipient_verified_at, m.allowed_origins,
                m.disabled_at, k.role AS api_role, k.id AS access_key_id
           FROM ajolopeso.merchant_access_keys k
           JOIN ajolopeso.merchants m ON m.id = k.merchant_id
          WHERE k.api_key_sha256 = $1 AND k.revoked_at IS NULL`,
        [apiKeyHash],
      );
      if (accessKey.rows[0]) return mapMerchant(accessKey.rows[0]);
      const result = await pool.query(
        `SELECT id, name, chain_id, token_address, recipient, recipient_verified_address, recipient_verified_at, allowed_origins, disabled_at
           FROM ajolopeso.merchants
          WHERE api_key_sha256 = $1`,
        [apiKeyHash],
      );
      return mapMerchant(result.rows[0]);
    },

    async findMerchantById(id) {
      const result = await pool.query(
        `SELECT id, name, chain_id, token_address, recipient, recipient_verified_address, recipient_verified_at, allowed_origins, disabled_at
           FROM ajolopeso.merchants WHERE id = $1`,
        [id],
      );
      return mapMerchant(result.rows[0]);
    },

    async createMerchantSession({ id, merchantId, expiresAt, accessRole = "owner", accessKeyId = null }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO ajolopeso.merchant_sessions (id, merchant_id, expires_at, access_role, access_key_id)
           VALUES ($1, $2, $3::timestamptz, $4, $5)`,
          [id, merchantId, expiresAt, accessRole, accessKeyId],
        );
        await client.query(
          `INSERT INTO ajolopeso.merchant_session_audit (merchant_id, session_id, action)
           VALUES ($1, $2, 'created')`,
          [merchantId, id],
        );
        await client.query("COMMIT");
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async findActiveMerchantSession({ id, merchantId, now = Date.now() }) {
      const result = await pool.query(
        `SELECT s.id AS session_id, s.access_role, s.access_key_id, m.id, m.name, m.chain_id, m.token_address,
                m.recipient, m.recipient_verified_address, m.recipient_verified_at, m.allowed_origins, m.disabled_at
           FROM ajolopeso.merchant_sessions s
           JOIN ajolopeso.merchants m ON m.id = s.merchant_id
          WHERE s.id = $1 AND s.merchant_id = $2 AND s.revoked_at IS NULL
            AND s.expires_at > $3::timestamptz
            AND (s.access_key_id IS NULL OR EXISTS (
              SELECT 1 FROM ajolopeso.merchant_access_keys k
               WHERE k.id = s.access_key_id AND k.revoked_at IS NULL
            ))`,
        [id, merchantId, new Date(now).toISOString()],
      );
      const row = result.rows[0];
      return row ? { ...mapMerchant(row), sessionId: row.session_id } : null;
    },

    async revokeMerchantSession({ sessionId, merchantId }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const revoked = await client.query(
          `UPDATE ajolopeso.merchant_sessions SET revoked_at = now()
            WHERE id = $1 AND merchant_id = $2 AND revoked_at IS NULL
            RETURNING id`,
          [sessionId, merchantId],
        );
        if (revoked.rows[0]) {
          await client.query(
            `INSERT INTO ajolopeso.merchant_session_audit (merchant_id, session_id, action)
             VALUES ($1, $2, 'revoked')`,
            [merchantId, sessionId],
          );
        }
        await client.query("COMMIT");
        return revoked.rowCount === 1;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async revokeAllMerchantSessions({ merchantId }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const revoked = await client.query(
          `UPDATE ajolopeso.merchant_sessions SET revoked_at = now()
            WHERE merchant_id = $1 AND revoked_at IS NULL AND expires_at > now()
            RETURNING id`,
          [merchantId],
        );
        await client.query(
          `INSERT INTO ajolopeso.merchant_session_audit (merchant_id, session_id, action)
           VALUES ($1, NULL, 'revoked_all')`,
          [merchantId],
        );
        await client.query("COMMIT");
        return revoked.rowCount;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async listMerchantSecurityAudit({ merchantId, limit, offset }) {
      const count = await pool.query(
        `SELECT count(*)::integer AS total
           FROM (
             SELECT id FROM ajolopeso.merchant_access_key_audit WHERE merchant_id = $1
             UNION ALL
             SELECT id FROM ajolopeso.merchant_api_key_audit WHERE merchant_id = $1
             UNION ALL
             SELECT id FROM ajolopeso.merchant_session_audit WHERE merchant_id = $1
           ) audit_events`,
        [merchantId],
      );
      const result = await pool.query(
        `SELECT id, category, action, key_id, label, role, created_at
           FROM (
             SELECT id, 'access_key'::text AS category, action, access_key_id AS key_id,
                    label, role, created_at
               FROM ajolopeso.merchant_access_key_audit WHERE merchant_id = $1
             UNION ALL
             SELECT id, 'api_key'::text AS category, action, NULL::uuid AS key_id,
                    NULL::text AS label, NULL::text AS role, created_at
               FROM ajolopeso.merchant_api_key_audit WHERE merchant_id = $1
             UNION ALL
             SELECT id, 'session'::text AS category, action, session_id AS key_id,
                    NULL::text AS label, NULL::text AS role, created_at
               FROM ajolopeso.merchant_session_audit WHERE merchant_id = $1
           ) audit_events
          ORDER BY created_at DESC, id DESC
          LIMIT $2 OFFSET $3`,
        [merchantId, limit, offset],
      );
      return { events: result.rows.map((row) => ({
        id: row.id, category: row.category, action: row.action, keyId: row.key_id,
        label: row.label, role: row.role, createdAt: row.created_at?.toISOString?.() || row.created_at,
      })), total: count.rows[0]?.total ?? 0 };
    },

    async createMerchant({ id, name, apiKeyHash, chainId, tokenAddress, tokenSymbol, tokenDecimals, recipient, allowedOrigins }) {
      const result = await pool.query(
        `INSERT INTO ajolopeso.merchants
           (id, name, api_key_sha256, chain_id, token_address, token_symbol, token_decimals, recipient, allowed_origins)
         VALUES ($1, $2, $3, $4, lower($5), $6, $7, lower($8), $9)
         RETURNING id, name, chain_id, token_address, token_symbol, token_decimals, recipient, allowed_origins, disabled_at`,
        [id, name, apiKeyHash, chainId, tokenAddress, tokenSymbol ?? null, tokenDecimals ?? null, recipient, allowedOrigins],
      );
      return mapMerchant(result.rows[0]);
    },

    async createOrGetOrder(order) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const control = await client.query(
          `SELECT paused FROM ajolopeso.global_payment_controls
            WHERE control_key = 'payment_intake_paused' FOR SHARE`,
        );
        if (control.rows[0]?.paused !== false) {
          const error = new Error(control.rows[0]?.paused === true ? "payments_paused" : "payment_intake_control_unavailable");
          error.code = error.message;
          throw error;
        }
        const inserted = await client.query(
          `INSERT INTO ajolopeso.orders
            (id, merchant_id, status, chain_id, token_address, recipient, amount_atomic,
            token_symbol, token_decimals, order_nonce, order_hash, expected_payer, customer_token_sha256,
            idempotency_key, request_digest, expires_at, payment_method, router_address, router_runtime_sha256)
         VALUES ($1, $2, 'pending', $3, lower($4), lower($5), $6, $7, $8, $9, lower($10),
                 lower($11), $12, $13, lower($14), $15::timestamptz, $16, lower($17), lower($18))
         ON CONFLICT (merchant_id, idempotency_key) DO NOTHING
         RETURNING *`,
          [
            order.id,
            order.merchantId,
            order.chainId,
            order.tokenAddress,
            order.recipient,
            order.amountAtomic,
            order.tokenSymbol ?? null,
            order.tokenDecimals ?? null,
            order.orderNonce,
            order.orderHash,
            order.expectedPayer,
            order.customerTokenHash,
            order.idempotencyKey,
            order.requestDigest,
            order.expiresAt,
            order.paymentMethod || "direct",
            order.routerAddress || null,
            order.routerRuntimeSha256 || null,
          ],
        );
        if (inserted.rows[0]) {
          await client.query("COMMIT");
          return { order: mapOrder(inserted.rows[0]), replayed: false };
        }

        const existing = await client.query(
          `SELECT * FROM ajolopeso.orders WHERE merchant_id = $1 AND idempotency_key = $2`,
          [order.merchantId, order.idempotencyKey],
        );
        if (!existing.rows[0]) throw new Error("Idempotent order insert returned no row.");
        await client.query("COMMIT");
        return { order: mapOrder(existing.rows[0]), replayed: true };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally { client.release(); }
    },

    async getOrder(id) {
      const result = await pool.query(`SELECT * FROM ajolopeso.orders WHERE id = $1`, [id]);
      return mapOrder(result.rows[0]);
    },

    async createMerchantRefundIntent({ id, merchantId, orderId, amountAtomic, expiresAt }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const orderResult = await client.query(
          `SELECT * FROM ajolopeso.orders WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
          [orderId, merchantId],
        );
        const order = orderResult.rows[0];
        if (!order) { await client.query("ROLLBACK"); return { ok: false, reason: "order_not_found" }; }
        if (order.status !== "confirmed") { await client.query("ROLLBACK"); return { ok: false, reason: "order_not_confirmed" }; }
        if (!order.payer_address) { await client.query("ROLLBACK"); return { ok: false, reason: "original_payer_unavailable" }; }
        await client.query(
          `UPDATE ajolopeso.merchant_refunds SET status = 'expired'
            WHERE order_id = $1 AND status = 'pending' AND submitted_transaction_hash IS NULL AND expires_at <= now()`,
          [orderId],
        );
        const reserved = await client.query(
          `SELECT COALESCE(sum(amount_atomic), 0)::text AS amount
             FROM ajolopeso.merchant_refunds
            WHERE order_id = $1 AND (status = 'confirmed' OR
                  (status = 'pending' AND (expires_at > now() OR submitted_transaction_hash IS NOT NULL)))`,
          [orderId],
        );
        const remaining = BigInt(order.amount_atomic) - BigInt(reserved.rows[0].amount);
        if (BigInt(amountAtomic) > remaining) { await client.query("ROLLBACK"); return { ok: false, reason: "refund_exceeds_remaining_amount" }; }
        const inserted = await client.query(
          `INSERT INTO ajolopeso.merchant_refunds
             (id, merchant_id, order_id, chain_id, token_address, recipient, amount_atomic, expires_at)
           VALUES ($1, $2, $3, $4, lower($5), lower($6), $7, $8::timestamptz)
           RETURNING *`,
          [id, merchantId, orderId, order.chain_id, order.token_address, order.payer_address, amountAtomic, expiresAt],
        );
        await client.query("COMMIT");
        return { ok: true, refund: mapMerchantRefund(inserted.rows[0]) };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async listMerchantRefunds({ merchantId, orderId }) {
      await pool.query(
        `UPDATE ajolopeso.merchant_refunds SET status = 'expired'
          WHERE merchant_id = $1 AND order_id = $2 AND status = 'pending'
            AND submitted_transaction_hash IS NULL AND expires_at <= now()`,
        [merchantId, orderId],
      );
      const result = await pool.query(
        `SELECT * FROM ajolopeso.merchant_refunds
          WHERE merchant_id = $1 AND order_id = $2 ORDER BY created_at DESC, id DESC`,
        [merchantId, orderId],
      );
      return result.rows.map(mapMerchantRefund);
    },

    async getMerchantRefund({ merchantId, refundId }) {
      const result = await pool.query(
        `SELECT r.*, o.payer_address, o.recipient AS merchant_payment_address
           FROM ajolopeso.merchant_refunds r
           JOIN ajolopeso.orders o ON o.id = r.order_id
          WHERE r.id = $1 AND r.merchant_id = $2`,
        [refundId, merchantId],
      );
      return result.rows[0] ? {
        ...mapMerchantRefund(result.rows[0]),
        payerAddress: result.rows[0].payer_address,
        merchantPaymentAddress: result.rows[0].merchant_payment_address,
      } : null;
    },

    async cancelMerchantRefundIntent({ merchantId, refundId }) {
      const result = await pool.query(
        `UPDATE ajolopeso.merchant_refunds SET status = 'cancelled'
          WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
            AND submitted_transaction_hash IS NULL
          RETURNING id`,
        [refundId, merchantId],
      );
      return result.rowCount === 1;
    },

    async rejectMerchantRefundIntent({ merchantId, refundId, transactionHash, resolutionCode }) {
      const safeCode = /^[a-z0-9_:-]{1,80}$/i.test(resolutionCode) ? resolutionCode : "refund_transaction_mismatch";
      const result = await pool.query(
        `UPDATE ajolopeso.merchant_refunds SET status = 'cancelled', resolution_code = $4
          WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
            AND submitted_transaction_hash = lower($3)
          RETURNING id`,
        [refundId, merchantId, transactionHash, safeCode],
      );
      return result.rowCount === 1;
    },

    async recordPendingMerchantRefundTransaction({ merchantId, refundId, transactionHash }) {
      try {
        const result = await pool.query(
          `UPDATE ajolopeso.merchant_refunds
              SET submitted_transaction_hash = lower($3)
            WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
              AND (expires_at > now() OR submitted_transaction_hash = lower($3))
              AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = lower($3))
            RETURNING id`,
          [refundId, merchantId, transactionHash],
        );
        return result.rowCount === 1;
      } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    },

    async confirmMerchantRefund({ merchantId, refundId, transactionHash, senderAddress, blockNumber }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const current = await client.query(
          `SELECT status, transaction_hash, submitted_transaction_hash, expires_at
             FROM ajolopeso.merchant_refunds WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
          [refundId, merchantId],
        );
        const row = current.rows[0];
        if (!row) { await client.query("ROLLBACK"); return { found: false }; }
        if (row.status === "confirmed" && row.transaction_hash === transactionHash.toLowerCase()) {
          await client.query("COMMIT");
          return { found: true, confirmed: true, replayed: true };
        }
        if (row.status !== "pending" || (row.submitted_transaction_hash && row.submitted_transaction_hash !== transactionHash.toLowerCase())
          || (!row.submitted_transaction_hash && new Date(row.expires_at).getTime() <= Date.now())) {
          await client.query("ROLLBACK");
          return { found: true, confirmed: false };
        }
        const updated = await client.query(
          `UPDATE ajolopeso.merchant_refunds
              SET status = 'confirmed', submitted_transaction_hash = lower($3), transaction_hash = lower($3),
                  sender_address = lower($4), block_number = $5, confirmed_at = now()
            WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
            RETURNING id`,
          [refundId, merchantId, transactionHash, senderAddress, blockNumber],
        );
        if (updated.rowCount !== 1) { await client.query("ROLLBACK"); return { found: true, confirmed: false }; }
        await client.query("COMMIT");
        return { found: true, confirmed: true, replayed: false };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        if (isUniqueViolation(error)) return { found: true, confirmed: false, reason: "refund_transaction_already_used" };
        throw error;
      } finally {
        client.release();
      }
    },

    async listMerchantOrders({ merchantId, limit, offset, filters = {} }) {
      const values = [merchantId, filters.status || null, filters.orderId || null, filters.from || null, filters.to || null];
      const where = `merchant_id = $1
            AND ($2::text IS NULL OR status = $2)
            AND ($3::text IS NULL OR id = $3)
            AND ($4::timestamptz IS NULL OR created_at >= $4::timestamptz)
            AND ($5::timestamptz IS NULL OR created_at < $5::timestamptz)`;
      const result = await pool.query(
        `SELECT * FROM ajolopeso.orders WHERE ${where}
          ORDER BY created_at DESC, id DESC
          LIMIT $6 OFFSET $7`,
        [...values, limit, offset],
      );
      const count = await pool.query(
        `SELECT count(*)::text AS total FROM ajolopeso.orders WHERE ${where}`,
        values,
      );
      return { orders: result.rows.map(mapOrder), total: Number(count.rows[0]?.total || 0) };
    },

    async claimDueWebhookDeliveries({ workerId, limit = 10, leaseSeconds = 120 }) {
      const result = await pool.query(
        `WITH due AS (
           SELECT d.id
             FROM ajolopeso.webhook_deliveries d
             JOIN ajolopeso.webhook_endpoints e ON e.id = d.endpoint_id
             JOIN ajolopeso.merchants m ON m.id = e.merchant_id
            WHERE d.status = 'pending' AND d.next_attempt_at <= now() AND e.active
              AND m.disabled_at IS NULL
              AND (d.lease_expires_at IS NULL OR d.lease_expires_at <= now())
            ORDER BY d.next_attempt_at, d.created_at
            FOR UPDATE OF d SKIP LOCKED
            LIMIT $2
         ), claimed AS (
           UPDATE ajolopeso.webhook_deliveries d
              SET lease_owner = $1, lease_expires_at = now() + make_interval(secs => $3)
             FROM due
            WHERE d.id = due.id
           RETURNING d.*
         )
         SELECT c.*, e.url, e.signing_secret_ciphertext
           FROM claimed c JOIN ajolopeso.webhook_endpoints e ON e.id = c.endpoint_id`,
        [workerId, limit, leaseSeconds],
      );
      return result.rows;
    },

    async completeWebhookDelivery({ deliveryId, workerId, httpStatus }) {
      const result = await pool.query(
        `UPDATE ajolopeso.webhook_deliveries
            SET status = 'delivered', delivered_at = now(), last_http_status = $3,
                lease_owner = NULL, lease_expires_at = NULL, last_error_code = NULL
          WHERE id = $1 AND lease_owner = $2 AND status = 'pending'
          RETURNING id`,
        [deliveryId, workerId, httpStatus],
      );
      return result.rowCount === 1;
    },

    async failWebhookDelivery({ deliveryId, workerId, httpStatus = null, errorCode, retryDelaySeconds, maxAttempts = 10 }) {
      const safeCode = /^[a-z0-9_:-]{1,80}$/i.test(errorCode) ? errorCode : "delivery_failed";
      const result = await pool.query(
        `UPDATE ajolopeso.webhook_deliveries
            SET attempts = attempts + 1,
                status = CASE WHEN attempts + 1 >= $6 THEN 'dead' ELSE 'pending' END,
                next_attempt_at = now() + make_interval(secs => $4),
                last_http_status = $3, last_error_code = $5,
                lease_owner = NULL, lease_expires_at = NULL
          WHERE id = $1 AND lease_owner = $2 AND status = 'pending'
          RETURNING status, attempts`,
        [deliveryId, workerId, httpStatus, retryDelaySeconds, safeCode, maxAttempts],
      );
      return result.rows[0] || null;
    },

    async listMerchantWebhookEndpoints({ merchantId }) {
      const result = await pool.query(
        `SELECT id, url, event_types, active, created_at, deactivated_at
           FROM ajolopeso.webhook_endpoints
          WHERE merchant_id = $1
          ORDER BY created_at DESC, id DESC`,
        [merchantId],
      );
      return result.rows;
    },

    async deactivateMerchantWebhookEndpoint({ merchantId, endpointId }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const endpoint = await client.query(
          `SELECT id, active, deactivated_at FROM ajolopeso.webhook_endpoints
            WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
          [endpointId, merchantId],
        );
        const row = endpoint.rows[0];
        if (!row) {
          await client.query("ROLLBACK");
          return null;
        }
        if (!row.active) {
          await client.query("COMMIT");
          return { id: row.id, active: false, deactivatedAt: row.deactivated_at?.toISOString?.() || row.deactivated_at, changed: false, stoppedDeliveries: 0 };
        }
        const updated = await client.query(
          `UPDATE ajolopeso.webhook_endpoints SET active = false, deactivated_at = now()
            WHERE id = $1 AND merchant_id = $2 RETURNING deactivated_at`,
          [endpointId, merchantId],
        );
        const stopped = await client.query(
          `UPDATE ajolopeso.webhook_deliveries
              SET status = 'dead', last_error_code = 'endpoint_deactivated',
                  lease_owner = NULL, lease_expires_at = NULL
            WHERE endpoint_id = $1 AND status = 'pending'`,
          [endpointId],
        );
        await client.query(
          `INSERT INTO ajolopeso.webhook_endpoint_audit (endpoint_id, merchant_id, action)
           VALUES ($1, $2, 'deactivated')`,
          [endpointId, merchantId],
        );
        await client.query("COMMIT");
        return { id: endpointId, active: false, deactivatedAt: updated.rows[0].deactivated_at.toISOString(), changed: true, stoppedDeliveries: stopped.rowCount };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async listMerchantWebhookDeliveries({ merchantId, endpointId, limit, offset, status = null }) {
      const endpoint = await pool.query(
        `SELECT id, active FROM ajolopeso.webhook_endpoints WHERE id = $1 AND merchant_id = $2`,
        [endpointId, merchantId],
      );
      if (!endpoint.rows[0]) return { endpoint: null, deliveries: [], total: 0 };
      const values = [merchantId, endpointId, status];
      const where = `merchant_id = $1 AND endpoint_id = $2 AND ($3::text IS NULL OR status = $3)`;
      const result = await pool.query(
        `SELECT id, event_type, order_id, status, attempts, manual_retries,
                next_attempt_at, last_http_status, last_error_code, created_at, delivered_at
           FROM ajolopeso.webhook_deliveries WHERE ${where}
          ORDER BY created_at DESC, id DESC LIMIT $4 OFFSET $5`,
        [...values, limit, offset],
      );
      const count = await pool.query(`SELECT count(*)::text AS total FROM ajolopeso.webhook_deliveries WHERE ${where}`, values);
      return { endpoint: endpoint.rows[0], deliveries: result.rows, total: Number(count.rows[0]?.total || 0) };
    },

    async retryMerchantWebhookDelivery({ merchantId, endpointId, deliveryId }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const endpoint = await client.query(
          `SELECT active FROM ajolopeso.webhook_endpoints
            WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
          [endpointId, merchantId],
        );
        if (!endpoint.rows[0]) {
          await client.query("ROLLBACK");
          return { found: false };
        }
        if (!endpoint.rows[0].active) {
          await client.query("ROLLBACK");
          return { found: true, retryable: false, reason: "endpoint_inactive" };
        }
        const retried = await client.query(
          `UPDATE ajolopeso.webhook_deliveries
              SET status = 'pending', attempts = 0, manual_retries = manual_retries + 1,
                  next_attempt_at = now(), last_http_status = NULL, last_error_code = NULL,
                  lease_owner = NULL, lease_expires_at = NULL
            WHERE id = $1 AND endpoint_id = $2 AND merchant_id = $3 AND status = 'dead'
            RETURNING id, manual_retries`,
          [deliveryId, endpointId, merchantId],
        );
        if (!retried.rows[0]) {
          const existing = await client.query(
            `SELECT id, status FROM ajolopeso.webhook_deliveries
              WHERE id = $1 AND endpoint_id = $2 AND merchant_id = $3`,
            [deliveryId, endpointId, merchantId],
          );
          await client.query("COMMIT");
          return existing.rows[0]
            ? { found: true, retryable: false, reason: `delivery_${existing.rows[0].status}` }
            : { found: false };
        }
        await client.query(
          `INSERT INTO ajolopeso.webhook_endpoint_audit (endpoint_id, merchant_id, delivery_id, action)
           VALUES ($1, $2, $3, 'retry_requested')`,
          [endpointId, merchantId, deliveryId],
        );
        await client.query("COMMIT");
        return { found: true, retryable: true, status: "pending", manualRetries: retried.rows[0].manual_retries };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async cancelPendingOrder({ merchantId, orderId }) {
      const cancelled = await pool.query(
        `UPDATE ajolopeso.orders
            SET status = CASE WHEN expires_at <= now() THEN 'expired' ELSE 'cancelled' END
          WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
            AND submitted_transaction_hash IS NULL
          RETURNING *`,
        [orderId, merchantId],
      );
      if (cancelled.rows[0]) return { order: mapOrder(cancelled.rows[0]), changed: cancelled.rows[0].status === "cancelled" };
      const existing = await pool.query(
        `SELECT * FROM ajolopeso.orders WHERE id = $1 AND merchant_id = $2`,
        [orderId, merchantId],
      );
      return { order: mapOrder(existing.rows[0]), changed: false };
    },

    async getOrderForCors(id) {
      const result = await pool.query(
        `SELECT o.id, m.allowed_origins
           FROM ajolopeso.orders o
           JOIN ajolopeso.merchants m ON m.id = o.merchant_id
          WHERE o.id = $1`,
        [id],
      );
      return result.rows[0] ? { id: result.rows[0].id, allowedOrigins: result.rows[0].allowed_origins || [] } : null;
    },

    async getPublicOrder(id, customerTokenHash) {
      const result = await pool.query(
        `SELECT o.*, m.allowed_origins
           FROM ajolopeso.orders o
           JOIN ajolopeso.merchants m ON m.id = o.merchant_id
          WHERE o.id = $1 AND o.customer_token_sha256 = $2`,
        [id, customerTokenHash],
      );
      return result.rows[0] ? { ...mapOrder(result.rows[0]), allowedOrigins: result.rows[0].allowed_origins || [] } : null;
    },

    async expireOrder(id) {
      await pool.query(
        `UPDATE ajolopeso.orders SET status = 'expired'
          WHERE id = $1 AND status = 'pending' AND submitted_transaction_hash IS NULL AND expires_at <= now()`,
        [id],
      );
    },

    async recordPendingTransaction({ orderId, transactionHash }) {
      try {
        const result = await pool.query(
          `UPDATE ajolopeso.orders
              SET submitted_transaction_hash = lower($2)
            WHERE id = $1 AND status = 'pending' AND (expires_at > now() OR submitted_transaction_hash = lower($2))
              AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = lower($2))
            RETURNING id`,
          [orderId, transactionHash],
        );
        return result.rowCount === 1;
      } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    },

    async claimTransactionAndConfirm({ orderId, transactionHash, blockNumber, payer = null, allowExpired = false }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const claim = await client.query(
          `INSERT INTO ajolopeso.payment_transaction_claims (chain_id, transaction_hash, order_id, block_number)
           SELECT o.chain_id, lower($2), o.id, $3
             FROM ajolopeso.orders o
            WHERE o.id = $1 AND (o.status = 'pending' OR ($4::boolean AND o.status = 'expired'))
              AND ($4::boolean OR o.expires_at > now() OR o.submitted_transaction_hash = lower($2))
              AND (o.submitted_transaction_hash IS NULL OR o.submitted_transaction_hash = lower($2))
           ON CONFLICT DO NOTHING
           RETURNING order_id`,
          [orderId, transactionHash, blockNumber, allowExpired],
        );
        if (claim.rowCount !== 1) {
          await client.query("ROLLBACK");
          return false;
        }
        const updated = await client.query(
          `UPDATE ajolopeso.orders
              SET status = 'confirmed', transaction_hash = lower($2),
                  submitted_transaction_hash = lower($2), confirmed_block = $3, confirmed_at = now(),
                  payer_address = lower($4)
            WHERE id = $1 AND (status = 'pending' OR ($5::boolean AND status = 'expired'))
              AND ($5::boolean OR expires_at > now() OR submitted_transaction_hash = lower($2))
              AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = lower($2))
            RETURNING id`,
          [orderId, transactionHash, blockNumber, payer, allowExpired],
        );
        if (updated.rowCount !== 1) {
          await client.query("ROLLBACK");
          return false;
        }
        await client.query(
          `WITH event_targets AS (
             SELECT gen_random_uuid() AS id, e.id AS endpoint_id, o.merchant_id, o.id AS order_id,
                    'order.confirmed'::text AS event_type, o.chain_id, o.token_address, o.recipient,
                    o.amount_atomic::text AS amount_atomic, o.transaction_hash,
                    o.confirmed_block::text AS confirmed_block, o.confirmed_at
               FROM ajolopeso.orders o
               JOIN ajolopeso.webhook_endpoints e ON e.merchant_id = o.merchant_id
              WHERE o.id = $1 AND e.active AND e.event_types @> ARRAY['order.confirmed']::text[]
           )
           INSERT INTO ajolopeso.webhook_deliveries
             (id, endpoint_id, merchant_id, order_id, event_type, payload)
           SELECT id, endpoint_id, merchant_id, order_id, event_type,
                  jsonb_build_object(
                    'id', id,
                    'type', event_type,
                    'createdAt', confirmed_at,
                    'data', jsonb_build_object(
                      'orderId', order_id,
                      'status', 'confirmed',
                      'chainId', chain_id,
                      'tokenAddress', token_address,
                      'recipient', recipient,
                      'amountAtomic', amount_atomic,
                      'transactionHash', transaction_hash,
                      'confirmedBlock', confirmed_block
                    )
                  )
             FROM event_targets
           ON CONFLICT (endpoint_id, order_id, event_type) DO NOTHING`,
          [orderId],
        );
        await client.query("COMMIT");
        return true;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        if (isUniqueViolation(error)) return false;
        throw error;
      } finally {
        client.release();
      }
    },

    async createOrGetFulfillmentGrant({ id, merchantId, orderId }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const order = await client.query(
          `SELECT id, merchant_id, status, transaction_hash
             FROM ajolopeso.orders
            WHERE id = $1 AND merchant_id = $2
            FOR UPDATE`,
          [orderId, merchantId],
        );
        const row = order.rows[0];
        if (!row) {
          await client.query("ROLLBACK");
          return { grant: null, replayed: false, reason: "order_not_found" };
        }
        if (row.status !== "confirmed" || !row.transaction_hash) {
          await client.query("ROLLBACK");
          return { grant: null, replayed: false, reason: "order_not_confirmed" };
        }
        const inserted = await client.query(
          `INSERT INTO ajolopeso.fulfillment_grants
             (id, merchant_id, order_id, transaction_hash)
           VALUES ($1, $2, $3, lower($4))
           ON CONFLICT (order_id) DO NOTHING
           RETURNING *`,
          [id, merchantId, orderId, row.transaction_hash],
        );
        if (inserted.rows[0]) {
          await client.query("COMMIT");
          return { grant: mapFulfillmentGrant(inserted.rows[0]), replayed: false };
        }
        const existing = await client.query(
          `SELECT * FROM ajolopeso.fulfillment_grants WHERE order_id = $1`,
          [orderId],
        );
        if (!existing.rows[0]) throw new Error("Fulfillment grant conflict returned no row.");
        if (existing.rows[0].merchant_id !== merchantId || existing.rows[0].transaction_hash !== row.transaction_hash) {
          await client.query("ROLLBACK");
          return { grant: null, replayed: false, reason: "fulfillment_grant_conflict" };
        }
        await client.query("COMMIT");
        return { grant: mapFulfillmentGrant(existing.rows[0]), replayed: true };
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch {}
        if (isUniqueViolation(error)) return { grant: null, replayed: false, reason: "fulfillment_transaction_already_used" };
        throw error;
      } finally {
        client.release();
      }
    },

    async claimOfflineIntentNonce({ orderId, token, payer, orderNonce, orderHash, expiresAt, intentDigest }) {
      const result = await pool.query(
        `INSERT INTO ajolopeso.offline_intent_claims
           (order_id, chain_id, token_address, payer_address, order_nonce,
            order_hash, intent_digest, intent_expires_at)
         SELECT o.id, o.chain_id, lower($2), lower($3), $4, lower($5), lower($6), to_timestamp($7::numeric)
           FROM ajolopeso.orders o
          WHERE o.id = $1 AND o.status = 'pending' AND o.expires_at > now()
         ON CONFLICT (chain_id, token_address, payer_address, order_nonce)
         DO UPDATE SET intent_digest = EXCLUDED.intent_digest
           WHERE ajolopeso.offline_intent_claims.order_id = EXCLUDED.order_id
             AND ajolopeso.offline_intent_claims.intent_digest = EXCLUDED.intent_digest
         RETURNING id`,
        [orderId, token, payer, orderNonce, orderHash, intentDigest, expiresAt],
      );
      return result.rowCount === 1;
    },
  };
}
