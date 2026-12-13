import { verifyAjolopesoWebhook } from "./webhook-verifier.mjs";

/**
 * Verify and atomically queue a confirmed order in the merchant's PostgreSQL DB.
 * The downstream fulfillment worker must itself perform idempotent delivery keyed
 * by orderId; this function never calls external delivery services.
 */
export async function consumeAjolopesoWebhook({ headers, rawBody, secret, pool, now = Date.now(), toleranceSeconds = 300 }) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool with connect() is required.");
  const event = verifyAjolopesoWebhook({ headers, rawBody, secret, now, toleranceSeconds });
  const client = await pool.connect();
  let began = false;
  try {
    await client.query("BEGIN");
    began = true;
    const receipt = await client.query(
      `INSERT INTO ajopeso_webhook_receipts (event_id, order_id, transaction_hash, payload)
       VALUES ($1::uuid, $2::uuid, $3, $4::jsonb)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [event.id, event.data.orderId, event.data.transactionHash.toLowerCase(), JSON.stringify(event)],
    );
    if (receipt.rowCount === 0) {
      const prior = await client.query(
        "SELECT order_id, transaction_hash FROM ajopeso_webhook_receipts WHERE event_id = $1::uuid",
        [event.id],
      );
      const row = prior.rows[0];
      if (!row || row.order_id !== event.data.orderId || row.transaction_hash.toLowerCase() !== event.data.transactionHash.toLowerCase()) {
        throw new Error("Webhook event ID was reused with different payment data.");
      }
      await client.query("COMMIT");
      began = false;
      return { accepted: true, duplicate: true, reason: "event_already_recorded", eventId: event.id, orderId: event.data.orderId };
    }

    const queued = await client.query(
      `INSERT INTO ajopeso_fulfillment_outbox (order_id, event_id, payload)
       VALUES ($1::uuid, $2::uuid, $3::jsonb)
       ON CONFLICT (order_id) DO NOTHING
       RETURNING order_id`,
      [event.data.orderId, event.id, JSON.stringify(event)],
    );
    await client.query("COMMIT");
    began = false;
    return {
      accepted: true,
      duplicate: queued.rowCount === 0,
      reason: queued.rowCount === 0 ? "order_already_queued" : "queued_for_fulfillment",
      eventId: event.id,
      orderId: event.data.orderId,
    };
  } catch (error) {
    if (began) await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
