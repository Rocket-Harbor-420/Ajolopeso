const ALLOWED_ROLES = new Set(["operator", "finance", "viewer"]);

function validate({ merchantId, label, role, apiKeyHash }) {
  if (typeof merchantId !== "string" || !merchantId.trim()) throw new TypeError("merchantId is required.");
  if (typeof label !== "string" || label.trim().length < 1 || label.trim().length > 80) throw new TypeError("label must be 1–80 characters.");
  if (!ALLOWED_ROLES.has(role)) throw new TypeError("role must be operator, finance, or viewer.");
  if (typeof apiKeyHash !== "string" || !/^[0-9a-f]{64}$/.test(apiKeyHash)) throw new TypeError("apiKeyHash must be a SHA-256 hex digest.");
}

export async function createMerchantAccessKey(pool, { id, merchantId, label, role, apiKeyHash }) {
  validate({ merchantId, label, role, apiKeyHash });
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO ajolopeso.merchant_access_keys (id, merchant_id, label, api_key_sha256, role)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, merchantId, label.trim(), apiKeyHash, role],
    );
    await client.query(
      `INSERT INTO ajolopeso.merchant_access_key_audit (merchant_id, access_key_id, action, label, role)
       VALUES ($1, $2, 'created', $3, $4)`,
      [merchantId, id, label.trim(), role],
    );
    await client.query("COMMIT");
    return { id, merchantId, label: label.trim(), role, created: true };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally { client.release(); }
}

export async function listMerchantAccessKeys(pool, { merchantId, limit = 50, offset = 0 }) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("A PostgreSQL pool is required.");
  if (typeof merchantId !== "string" || !merchantId.trim()) throw new TypeError("merchantId is required.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw new TypeError("Invalid access-key pagination.");
  const count = await pool.query("SELECT count(*)::integer AS total FROM ajolopeso.merchant_access_keys WHERE merchant_id = $1", [merchantId]);
  const result = await pool.query(
    `SELECT id, label, role, created_at, revoked_at FROM ajolopeso.merchant_access_keys
      WHERE merchant_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
    [merchantId, limit, offset],
  );
  return { merchantId, accessKeys: result.rows, total: count.rows[0]?.total ?? 0, limit, offset, nextOffset: offset + limit < (count.rows[0]?.total ?? 0) ? offset + limit : null };
}

export async function revokeMerchantAccessKey(pool, { merchantId, keyId }) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  if (typeof merchantId !== "string" || !merchantId.trim()) throw new TypeError("merchantId is required.");
  if (typeof keyId !== "string" || !/^[0-9a-f-]{36}$/i.test(keyId)) throw new TypeError("keyId must be a UUID.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const revoked = await client.query(
      `UPDATE ajolopeso.merchant_access_keys SET revoked_at = now()
        WHERE id = $1 AND merchant_id = $2 AND revoked_at IS NULL
        RETURNING label, role`,
      [keyId, merchantId],
    );
    if (!revoked.rows[0]) {
      await client.query("COMMIT");
      return { found: false, revokedSessions: 0 };
    }
    const sessions = await client.query(
      `UPDATE ajolopeso.merchant_sessions SET revoked_at = now()
        WHERE merchant_id = $1 AND access_key_id = $2 AND revoked_at IS NULL AND expires_at > now()
        RETURNING id`,
      [merchantId, keyId],
    );
    await client.query(
      `INSERT INTO ajolopeso.merchant_access_key_audit (merchant_id, access_key_id, action, label, role)
       VALUES ($1, $2, 'revoked', $3, $4)`,
      [merchantId, keyId, revoked.rows[0].label, revoked.rows[0].role],
    );
    await client.query("COMMIT");
    return { found: true, revokedSessions: sessions.rowCount };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally { client.release(); }
}
