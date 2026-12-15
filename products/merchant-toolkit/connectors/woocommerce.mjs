import { createAjolopesoCheckout } from "./node-checkout.mjs";
import { verifyAjolopesoWebhook } from "./webhook-verifier.mjs";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const ADDRESS = /^0x[0-9a-f]{40}$/i;

/** Convert a USD order total to USDC units under an explicitly agreed 1:1 quote. */
export function usdToUsdcAtomic(total, currency, quote) {
  if (currency !== "USD" || quote !== "USD_USDC_1_TO_1" ||
      typeof total !== "string" || !/^(0|[1-9][0-9]*)(\.[0-9]{1,6})?$/.test(total)) {
    throw new Error("An explicit USD/USDC 1:1 quote and a valid USD total are required.");
  }
  const [whole, fraction = ""] = total.split(".");
  const amount = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  if (amount <= 0n || amount >= (1n << 256n)) throw new Error("Invalid order amount.");
  return amount.toString();
}

function wooOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("WooCommerce must use an HTTPS origin.");
  }
  return url;
}

async function wooRequest(config, orderId, body) {
  if (!Number.isSafeInteger(orderId) || orderId < 1) throw new Error("Invalid WooCommerce order ID.");
  if (!config.wooKey || !config.wooSecret) throw new Error("WooCommerce credentials are required.");
  const url = new URL("/wp-json/wc/v3/orders/" + orderId, wooOrigin(config.wooOrigin));
  const response = await (config.fetchImpl || globalThis.fetch)(url, {
    method: body ? "PUT" : "GET",
    headers: {
      authorization: "Basic " + Buffer.from(config.wooKey + ":" + config.wooSecret).toString("base64"),
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("WooCommerce returned HTTP " + response.status + ".");
  const result = await response.json();
  if (result.id !== orderId) throw new Error("WooCommerce returned a different order.");
  return result;
}

function validatePending(order, config) {
  if (order.status !== "pending" || order.payment_method !== "ajolopeso") {
    throw new Error("Order must be pending with the Ajolopeso payment method.");
  }
  return usdToUsdcAtomic(order.total, order.currency, config.quote);
}

/**
 * Called by a trusted merchant backend after it creates the Woo order.
 * The PostgreSQL mapping must be durable before the checkout URL is returned.
 */
export async function createWooCheckout({ wooOrderId, config, pool }) {
  const order = await wooRequest(config, wooOrderId);
  const amountAtomic = validatePending(order, config);
  const site = wooOrigin(config.wooOrigin).origin;
  const key = "woo:" + config.storeId + ":" + wooOrderId;
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(config.storeId)) throw new Error("Invalid store ID.");
  const checkout = await createAjolopesoCheckout({
    apiOrigin: config.apiOrigin,
    merchantApiKey: config.merchantApiKey,
    checkoutOrigin: config.checkoutOrigin,
    amountAtomic,
    idempotencyKey: key,
    fetchImpl: config.fetchImpl || globalThis.fetch,
  });
  const saved = await pool.query(
    `INSERT INTO ajolo_woo_orders (ajolo_order_id, store_origin, woo_order_id, amount_atomic)
     VALUES ($1::uuid, $2, $3, $4)
     ON CONFLICT (store_origin, woo_order_id) DO UPDATE SET woo_order_id = EXCLUDED.woo_order_id
     RETURNING ajolo_order_id, amount_atomic`,
    [checkout.orderId, site, wooOrderId, amountAtomic],
  );
  if (saved.rows[0]?.ajolo_order_id !== checkout.orderId || saved.rows[0]?.amount_atomic !== amountAtomic) {
    throw new Error("Existing order mapping differs. Review before continuing.");
  }
  return checkout;
}

/**
 * Verify and queue a confirmed payment. The HTTP handler must provide raw bytes.
 * No Woo order is marked paid during receipt of the webhook.
 */
export async function queueWooPayment({ headers, rawBody, secret, expectedRecipient, pool, now = Date.now() }) {
  if (!ADDRESS.test(expectedRecipient || "")) throw new Error("Expected recipient is required.");
  const event = verifyAjolopesoWebhook({ headers, rawBody, secret, now });
  const data = event.data;
  if (data.chainId !== 8453 || data.tokenAddress.toLowerCase() !== USDC ||
      data.recipient.toLowerCase() !== expectedRecipient.toLowerCase()) {
    throw new Error("Payment network, token or recipient does not match.");
  }
  const result = await pool.query(
    `UPDATE ajolo_woo_orders SET tx_hash = $2, updated_at = now()
     WHERE ajolo_order_id = $1::uuid AND amount_atomic = $3
       AND (tx_hash IS NULL OR tx_hash = $2)
     RETURNING ajolo_order_id`,
    [data.orderId, data.transactionHash.toLowerCase(), data.amountAtomic],
  );
  if (result.rowCount !== 1) throw new Error("No matching order or conflicting payment.");
  return { queued: true, orderId: data.orderId };
}

/**
 * Process one durable payment. A retry checks the Woo transaction ID first.
 * Hold a row lock through the short HTTPS request to prevent concurrent workers.
 */
export async function reconcileNextWooPayment({ config, pool }) {
  const client = await pool.connect();
  let began = false;
  try {
    await client.query("BEGIN");
    began = true;
    const selected = await client.query(
      `SELECT * FROM ajolo_woo_orders WHERE tx_hash IS NOT NULL AND reconciled_at IS NULL
       AND store_origin = $1 ORDER BY updated_at FOR UPDATE SKIP LOCKED LIMIT 1`,
      [wooOrigin(config.wooOrigin).origin],
    );
    if (!selected.rowCount) {
      await client.query("COMMIT");
      began = false;
      return null;
    }
    const row = selected.rows[0];
    const id = Number(row.woo_order_id);
    const order = await wooRequest(config, id);
    if (usdToUsdcAtomic(order.total, order.currency, config.quote) !== row.amount_atomic ||
        order.payment_method !== "ajolopeso") throw new Error("Woo order changed after checkout.");
    const alreadyPaid = ["processing", "completed"].includes(order.status) &&
      String(order.transaction_id).toLowerCase() === row.tx_hash;
    if (!alreadyPaid) {
      validatePending(order, config);
      const updated = await wooRequest(config, id, { set_paid: true, transaction_id: row.tx_hash });
      if (!["processing", "completed"].includes(updated.status) ||
          String(updated.transaction_id).toLowerCase() !== row.tx_hash) {
        throw new Error("WooCommerce did not confirm the payment update.");
      }
    }
    await client.query("UPDATE ajolo_woo_orders SET reconciled_at = now(), updated_at = now() WHERE ajolo_order_id = $1", [row.ajolo_order_id]);
    await client.query("COMMIT");
    began = false;
    return { wooOrderId: id, transactionHash: row.tx_hash, alreadyPaid };
  } catch (error) {
    if (began) await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
