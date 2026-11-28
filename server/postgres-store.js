function mapMerchant(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    chainId: row.chain_id,
    tokenAddress: row.token_address,
    recipient: row.recipient,
    allowedOrigins: row.allowed_origins || [],
    disabledAt: row.disabled_at ? new Date(row.disabled_at).toISOString() : null,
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
    recipient: row.recipient,
    amountAtomic: String(row.amount_atomic),
    orderNonce: String(row.order_nonce),
    orderHash: row.order_hash,
    expectedPayer: row.expected_payer,
    payer: row.expected_payer,
    expiresAt: new Date(row.expires_at).toISOString(),
    transactionHash: row.transaction_hash,
    submittedTransactionHash: row.submitted_transaction_hash,
    confirmedBlock: row.confirmed_block == null ? null : String(row.confirmed_block),
    requestDigest: row.request_digest,
    customerTokenHash: row.customer_token_sha256,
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

function isUniqueViolation(error) {
  return error?.code === "23505";
}

/** PostgreSQL adapter. `pool` is a node-postgres Pool or compatible driver. */
export function createPostgresStore(pool) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with query() and connect() is required.");
  }

  return {
    async findMerchantByApiKeyHash(apiKeyHash) {
      const result = await pool.query(
        `SELECT id, name, chain_id, token_address, recipient, allowed_origins, disabled_at
           FROM ajolopeso.merchants
          WHERE api_key_sha256 = $1`,
        [apiKeyHash],
      );
      return mapMerchant(result.rows[0]);
    },

    async createMerchant({ id, name, apiKeyHash, chainId, tokenAddress, recipient, allowedOrigins }) {
      const result = await pool.query(
        `INSERT INTO ajolopeso.merchants
           (id, name, api_key_sha256, chain_id, token_address, recipient, allowed_origins)
         VALUES ($1, $2, $3, $4, lower($5), lower($6), $7)
         RETURNING id, name, chain_id, token_address, recipient, allowed_origins, disabled_at`,
        [id, name, apiKeyHash, chainId, tokenAddress, recipient, allowedOrigins],
      );
      return mapMerchant(result.rows[0]);
    },

    async createOrGetOrder(order) {
      const inserted = await pool.query(
        `INSERT INTO ajolopeso.orders
            (id, merchant_id, status, chain_id, token_address, recipient, amount_atomic,
            order_nonce, order_hash, expected_payer, customer_token_sha256,
            idempotency_key, request_digest, expires_at)
         VALUES ($1, $2, 'pending', $3, lower($4), lower($5), $6, $7, lower($8),
                 lower($9), $10, $11, lower($12), $13::timestamptz)
         ON CONFLICT (merchant_id, idempotency_key) DO NOTHING
         RETURNING *`,
        [
          order.id,
          order.merchantId,
          order.chainId,
          order.tokenAddress,
          order.recipient,
          order.amountAtomic,
          order.orderNonce,
          order.orderHash,
          order.expectedPayer,
          order.customerTokenHash,
          order.idempotencyKey,
          order.requestDigest,
          order.expiresAt,
        ],
      );
      if (inserted.rows[0]) return { order: mapOrder(inserted.rows[0]), replayed: false };

      const existing = await pool.query(
        `SELECT * FROM ajolopeso.orders WHERE merchant_id = $1 AND idempotency_key = $2`,
        [order.merchantId, order.idempotencyKey],
      );
      if (!existing.rows[0]) throw new Error("Idempotent order insert returned no row.");
      return { order: mapOrder(existing.rows[0]), replayed: true };
    },

    async getOrder(id) {
      const result = await pool.query(`SELECT * FROM ajolopeso.orders WHERE id = $1`, [id]);
      return mapOrder(result.rows[0]);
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
          WHERE id = $1 AND status = 'pending' AND expires_at <= now()`,
        [id],
      );
    },

    async recordPendingTransaction({ orderId, transactionHash }) {
      try {
        const result = await pool.query(
          `UPDATE ajolopeso.orders
              SET submitted_transaction_hash = lower($2)
            WHERE id = $1 AND status = 'pending' AND expires_at > now()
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

    async claimTransactionAndConfirm({ orderId, transactionHash, blockNumber }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const claim = await client.query(
          `INSERT INTO ajolopeso.payment_transaction_claims (chain_id, transaction_hash, order_id, block_number)
           SELECT 421614, lower($2), o.id, $3
             FROM ajolopeso.orders o
            WHERE o.id = $1 AND o.status = 'pending' AND o.expires_at > now()
              AND (o.submitted_transaction_hash IS NULL OR o.submitted_transaction_hash = lower($2))
           ON CONFLICT DO NOTHING
           RETURNING order_id`,
          [orderId, transactionHash, blockNumber],
        );
        if (claim.rowCount !== 1) {
          await client.query("ROLLBACK");
          return false;
        }
        const updated = await client.query(
          `UPDATE ajolopeso.orders
              SET status = 'confirmed', transaction_hash = lower($2),
                  submitted_transaction_hash = lower($2), confirmed_block = $3, confirmed_at = now()
            WHERE id = $1 AND status = 'pending' AND expires_at > now()
              AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = lower($2))
            RETURNING id`,
          [orderId, transactionHash, blockNumber],
        );
        if (updated.rowCount !== 1) {
          await client.query("ROLLBACK");
          return false;
        }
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
