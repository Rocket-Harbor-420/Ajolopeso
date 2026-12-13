/** Atomically replace a merchant's API-key hash and revoke its browser sessions. */
export async function rotateMerchantApiKey(pool, { merchantId, apiKeyHash }) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  if (typeof merchantId !== "string" || !merchantId.trim()) throw new TypeError("merchantId is required.");
  if (typeof apiKeyHash !== "string" || !/^[0-9a-f]{64}$/.test(apiKeyHash)) throw new TypeError("apiKeyHash must be a SHA-256 hex digest.");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const merchant = await client.query(
      `UPDATE ajolopeso.merchants SET api_key_sha256 = $2 WHERE id = $1 RETURNING id`,
      [merchantId, apiKeyHash],
    );
    if (!merchant.rows[0]) {
      await client.query("ROLLBACK");
      return { found: false, revokedSessions: 0 };
    }
    const sessions = await client.query(
      `UPDATE ajolopeso.merchant_sessions SET revoked_at = now()
        WHERE merchant_id = $1 AND revoked_at IS NULL AND expires_at > now()
        RETURNING id`,
      [merchantId],
    );
    await client.query(
      `INSERT INTO ajolopeso.merchant_api_key_audit (merchant_id, action, revoked_sessions)
       VALUES ($1, 'rotated', $2)`,
      [merchantId, sessions.rowCount],
    );
    await client.query("COMMIT");
    return { found: true, revokedSessions: sessions.rowCount };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    throw error;
  } finally {
    client.release();
  }
}
