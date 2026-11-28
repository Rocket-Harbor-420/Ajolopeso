import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TX_HASH = /^0x[0-9a-f]{64}$/i;
const SKU = /^[A-Za-z0-9._:-]{1,120}$/;

function invalidGrant() {
  const error = new Error("A confirmed fulfillment grant with valid identifiers is required.");
  error.code = "invalid_fulfillment_grant";
  return error;
}

/**
 * Records one digital entitlement for an authenticated Ajolopeso fulfillment
 * grant. The unique grant/order constraints make repeated and concurrent
 * deliveries return the same entitlement instead of issuing another one.
 * The database executor must already be connected to the merchant's own store.
 */
export async function createOrGetReferenceEntitlement(db, { grant, sku }) {
  if (!db || typeof db.query !== "function" || !grant ||
      !UUID.test(grant.id ?? "") || !UUID.test(grant.orderId ?? "") ||
      !UUID.test(grant.merchantId ?? "") || !TX_HASH.test(grant.transactionHash ?? "") ||
      grant.status !== "confirmed" ||
      !SKU.test(sku ?? "")) {
    throw invalidGrant();
  }

  const entitlementId = randomUUID();
  const inserted = await db.query(
    `INSERT INTO reference_store.digital_entitlements
       (id, fulfillment_grant_id, merchant_id, order_id, transaction_hash, sku)
     VALUES ($1, $2, $3, $4, lower($5), $6)
     ON CONFLICT DO NOTHING
     RETURNING id, fulfillment_grant_id, merchant_id, order_id, transaction_hash, sku, created_at`,
    [entitlementId, grant.id, grant.merchantId, grant.orderId, grant.transactionHash, sku],
  );

  if (inserted.rows[0]) return { entitlement: inserted.rows[0], replayed: false };

  const existing = await db.query(
    `SELECT id, fulfillment_grant_id, merchant_id, order_id, transaction_hash, sku, created_at
       FROM reference_store.digital_entitlements
      WHERE fulfillment_grant_id = $1 OR order_id = $2
      ORDER BY created_at
      LIMIT 1`,
    [grant.id, grant.orderId],
  );
  const row = existing.rows[0];
  if (!row || row.fulfillment_grant_id !== grant.id ||
      row.merchant_id !== grant.merchantId || row.order_id !== grant.orderId ||
      row.transaction_hash !== grant.transactionHash.toLowerCase() || row.sku !== sku) {
    const error = new Error("The order or grant already has a different entitlement.");
    error.code = "fulfillment_entitlement_conflict";
    throw error;
  }
  return { entitlement: row, replayed: true };
}
