const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const schema = [
  `CREATE TABLE IF NOT EXISTS ajopeso_webhook_endpoints (
    id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id),
    url TEXT NOT NULL, secret_envelope TEXT NOT NULL, active INTEGER NOT NULL CHECK (active IN (0,1)), created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ajopeso_webhook_deliveries (
    id TEXT PRIMARY KEY, endpoint_id TEXT NOT NULL REFERENCES ajopeso_webhook_endpoints(id),
    event_id TEXT NOT NULL REFERENCES ajopeso_payment_events(id), attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT NOT NULL, lease_id TEXT, lease_until TEXT, delivered_at TEXT, last_status INTEGER,
    UNIQUE(endpoint_id,event_id))`,
  `CREATE INDEX IF NOT EXISTS ajopeso_webhook_due ON ajopeso_webhook_deliveries(next_attempt_at, delivered_at)`,
];
export async function initializeWebhooks(db) {
  await db.batch(schema.map(sql => db.prepare(sql)));
}
function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function decode(text) {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}
async function encryptionKey(env) {
  if (typeof env.BACKUP_ENCRYPTION_KEY !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(env.BACKUP_ENCRYPTION_KEY)) throw new Error("webhook_key_unavailable");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode("ajolopeso-webhook-key-v1\n" + env.BACKUP_ENCRYPTION_KEY));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
function validUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && !url.hash && !url.port &&
      /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) &&
      !/(?:^|\.)(?:localhost|local|internal|invalid|test|example)$/.test(host);
  } catch { return false; }
}
export async function registerWebhook(db, env, merchantId, url, secret) {
  if (!UUID.test(merchantId) || !validUrl(url) || typeof secret !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(secret)) throw new Error("invalid_webhook_configuration");
  const merchant = await db.prepare("SELECT id FROM ajopeso_merchants WHERE id=? AND disabled_at IS NULL").bind(merchantId).first();
  if (!merchant) throw new Error("merchant_not_found");
  await initializeWebhooks(db);
  const id = crypto.randomUUID(), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(env);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(id) }, key, encoder.encode(secret));
  const envelope = JSON.stringify({ iv: encode(iv), ciphertext: encode(ciphertext) });
  await db.prepare("INSERT INTO ajopeso_webhook_endpoints (id,merchant_id,url,secret_envelope,active,created_at) VALUES (?,?,?,?,1,?)")
    .bind(id, merchantId, url, envelope, new Date().toISOString()).run();
  return { endpointId: id, active: true, eventTypes: ["order.confirmed"] };
}
async function signature(secret, timestamp, body) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(timestamp + "." + body)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
// Confirmed events are the durable source of truth. A delivery is created once per endpoint and event.
export async function dispatchWebhooks(db, env, fetchImpl = fetch) {
  await initializeWebhooks(db);
  const now = new Date().toISOString();
  await db.prepare(`INSERT OR IGNORE INTO ajopeso_webhook_deliveries
    (id,endpoint_id,event_id,attempts,next_attempt_at)
    SELECT e.id || ':' || w.id,w.id,e.id,0,? FROM ajopeso_payment_events e
    JOIN ajopeso_orders o ON o.id=e.order_id JOIN ajopeso_webhook_endpoints w ON w.merchant_id=o.merchant_id
    WHERE e.event_type='order.confirmed' AND o.status='confirmed' AND w.active=1 AND e.created_at>=w.created_at`).bind(now).run();
  const due = await db.prepare(`SELECT d.id,d.endpoint_id,d.event_id,d.attempts,w.url,w.secret_envelope,
    e.created_at,o.id AS order_id,o.chain_id,o.token_address,o.recipient,o.amount_atomic,o.transaction_hash,o.confirmed_block
    FROM ajopeso_webhook_deliveries d JOIN ajopeso_webhook_endpoints w ON w.id=d.endpoint_id
    JOIN ajopeso_payment_events e ON e.id=d.event_id JOIN ajopeso_orders o ON o.id=e.order_id
    WHERE w.active=1 AND d.delivered_at IS NULL AND d.attempts<5 AND d.next_attempt_at<=?
    AND (d.lease_until IS NULL OR d.lease_until<=?) ORDER BY d.next_attempt_at LIMIT 20`).bind(now, now).all();
  const results = { delivered: 0, failed: 0, claimed: 0 };
  for (const row of due.results || []) {
    const lease = crypto.randomUUID(), until = new Date(Date.now() + 30000).toISOString();
    const claim = await db.prepare(`UPDATE ajopeso_webhook_deliveries SET lease_id=?,lease_until=?,attempts=attempts+1
      WHERE id=? AND delivered_at IS NULL AND attempts<5 AND (lease_until IS NULL OR lease_until<=?)`)
      .bind(lease, until, row.id, now).run();
    if (Number(claim.meta?.changes || 0) !== 1) continue;
    results.claimed++;
    let status = 0, delivered = false;
    try {
      if (!validUrl(row.url)) throw new Error("invalid_destination");
      const envelope = JSON.parse(row.secret_envelope);
      const secret = new TextDecoder().decode(await crypto.subtle.decrypt({
        name: "AES-GCM", iv: decode(envelope.iv), additionalData: encoder.encode(row.endpoint_id),
      }, await encryptionKey(env), decode(envelope.ciphertext)));
      const body = JSON.stringify({ id: row.event_id, type: "order.confirmed", createdAt: row.created_at, data: {
        orderId: row.order_id, status: "confirmed", chainId: Number(row.chain_id), tokenAddress: row.token_address,
        recipient: row.recipient, amountAtomic: String(row.amount_atomic), transactionHash: row.transaction_hash,
        confirmedBlock: String(row.confirmed_block),
      } });
      const timestamp = String(Math.floor(Date.now()/1000));
      const response = await fetchImpl(row.url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { "content-type": "application/json", "x-ajolopeso-event-id": row.event_id,
          "x-ajolopeso-event-type": "order.confirmed", "x-ajolopeso-timestamp": timestamp,
          "x-ajolopeso-signature": "sha256=" + await signature(secret, timestamp, body) }, body });
      status = response.status; delivered = response.ok;
    } catch { /* No URL, secret or response body is logged. */ }
    const next = new Date(Date.now() + Math.min(3600000, 30000 * 2 ** row.attempts)).toISOString();
    await db.prepare(`UPDATE ajopeso_webhook_deliveries SET delivered_at=?,next_attempt_at=?,last_status=?,lease_id=NULL,lease_until=NULL
      WHERE id=? AND lease_id=?`).bind(delivered ? new Date().toISOString() : null, next, status, row.id, lease).run();
    if (delivered) results.delivered++; else results.failed++;
  }
  return results;
}
