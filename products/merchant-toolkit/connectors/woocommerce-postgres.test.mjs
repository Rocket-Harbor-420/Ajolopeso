import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { createWooCheckout, queueWooPayment, reconcileNextWooPayment } from "./woocommerce.mjs";

test("merchant mapping, signed payment and recovery use PostgreSQL", async () => {
  const db = new PGlite();
  const wrap = async (sql, params = []) => {
    const result = await db.query(sql, params);
    return { rows: result.rows, rowCount: result.rows.length || result.affectedRows || 0 };
  };
  const pool = { query: wrap, connect: async () => ({ query: wrap, release() {} }) };
  const orderId = "123e4567-e89b-42d3-a456-426614174000";
  const eventId = "123e4567-e89b-42d3-a456-426614174001";
  const recipient = "0x" + "11".repeat(20);
  const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
  const hash = "0x" + "ab".repeat(32);
  let paid = false;
  let updates = 0;
  const config = {
    wooOrigin: "https://shop.example", wooKey: "key", wooSecret: "secret",
    apiOrigin: "https://api.example", checkoutOrigin: "https://checkout.example",
    merchantApiKey: "k".repeat(32), storeId: "store_12345678", quote: "USD_USDC_1_TO_1",
    async fetchImpl(url, init) {
      if (url.hostname === "api.example") return Response.json({
        id: orderId, customerToken: "t".repeat(32), amountAtomic: "12500000",
        chainId: 8453, environment: "production", tokenAddress: token,
        tokenSymbol: "USDC", tokenDecimals: 6, status: "pending",
      });
      if (init.method === "PUT") { paid = true; updates++; }
      return Response.json({ id: 42, status: paid ? "processing" : "pending", total: "12.50",
        currency: "USD", payment_method: "ajolopeso", transaction_id: paid ? hash : "" });
    },
  };
  try {
    await db.exec(await readFile(new URL("./woocommerce-schema.sql", import.meta.url), "utf8"));
    const checkout = await createWooCheckout({ wooOrderId: 42, config, pool });
    assert.equal(checkout.orderId, orderId);
    assert.ok(checkout.checkoutUrl.startsWith("https://checkout.example/"));
    const now = Date.now();
    const timestamp = String(Math.floor(now / 1000));
    const secret = "s".repeat(32);
    const rawBody = Buffer.from(JSON.stringify({ id: eventId, type: "order.confirmed",
      createdAt: new Date(now).toISOString(), data: { orderId, status: "confirmed",
        chainId: 8453, tokenAddress: token, recipient, amountAtomic: "12500000",
        transactionHash: hash, confirmedBlock: "123" } }));
    const signature = createHmac("sha256", secret).update(timestamp + ".").update(rawBody).digest("hex");
    const headers = { "x-ajolopeso-timestamp": timestamp, "x-ajolopeso-event-id": eventId,
      "x-ajolopeso-event-type": "order.confirmed", "x-ajolopeso-signature": "sha256=" + signature };
    await queueWooPayment({ headers, rawBody, secret, now, expectedRecipient: recipient, pool });
    await queueWooPayment({ headers, rawBody, secret, now, expectedRecipient: recipient, pool });
    assert.equal((await reconcileNextWooPayment({ config, pool })).wooOrderId, 42);
    assert.equal(await reconcileNextWooPayment({ config, pool }), null);
    assert.equal(updates, 1);
  } finally {
    await db.close();
  }
});
