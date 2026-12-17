const schema = [
  `CREATE TABLE IF NOT EXISTS ajopeso_refund_requests (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES ajopeso_orders(id),
    merchant_id TEXT NOT NULL REFERENCES ajopeso_merchants(id), original_transaction_hash TEXT NOT NULL,
    chain_id INTEGER NOT NULL CHECK(chain_id=8453), token_address TEXT NOT NULL,
    recipient TEXT NOT NULL,payer TEXT NOT NULL,amount_atomic TEXT NOT NULL,order_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,expires_at TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('requested','confirmed')),
    transaction_hash TEXT UNIQUE,confirmed_block TEXT,confirmed_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS ajopeso_refunds_merchant ON ajopeso_refund_requests(merchant_id,created_at)`,
];
export async function initializeRefunds(db) { await db.batch(schema.map(sql => db.prepare(sql))); }
export function refundOrder(row) {
  return { id: row.id, orderId: row.order_id, merchantId: row.merchant_id, status: row.status === "requested" ? "pending" : row.status,
    chainId: Number(row.chain_id), tokenAddress: row.token_address, recipient: row.recipient, payer: row.payer,
    amountAtomic: row.amount_atomic, orderHash: row.order_hash, createdAt: row.created_at, expiresAt: row.expires_at,
    transactionHash: row.transaction_hash || null, confirmedBlock: row.confirmed_block || null };
}
export async function createRefund(db, merchantId, orderId, digest) {
  await initializeRefunds(db);
  const order = await db.prepare("SELECT * FROM ajopeso_orders WHERE id=? AND merchant_id=? AND status='confirmed'")
    .bind(orderId, merchantId).first();
  if (!order?.transaction_hash || !order.payer_address || !order.confirmed_block) throw new Error("confirmed_order_required");
  const id = crypto.randomUUID(), created = new Date().toISOString(), expires = new Date(Date.now()+30*86400000).toISOString();
  const hash = "0x" + await digest(JSON.stringify({ id, orderId, merchantId, original: order.transaction_hash,
    payer: order.recipient, recipient: order.payer_address, amount: order.amount_atomic, created, expires }));
  await db.prepare(`INSERT OR IGNORE INTO ajopeso_refund_requests
    (id,order_id,merchant_id,original_transaction_hash,chain_id,token_address,recipient,payer,amount_atomic,order_hash,created_at,expires_at,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'requested')`)
    .bind(id, orderId, merchantId, order.transaction_hash, order.chain_id, order.token_address, order.payer_address,
      order.recipient, order.amount_atomic, hash, created, expires).run();
  const row = await db.prepare("SELECT * FROM ajopeso_refund_requests WHERE order_id=? AND merchant_id=?").bind(orderId, merchantId).first();
  if (!row) throw new Error("refund_storage_unavailable");
  return refundOrder(row);
}
