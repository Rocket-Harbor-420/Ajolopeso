import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { usdToUsdcAtomic, queueWooPayment, reconcileNextWooPayment } from "./woocommerce.mjs";

const recipient = "0x1111111111111111111111111111111111111111";
const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const orderId = "123e4567-e89b-42d3-a456-426614174000";
const eventId = "123e4567-e89b-42d3-a456-426614174001";
const hash = "0x" + "ab".repeat(32);
const secret = "a".repeat(32);
const now = 1797310000000;

function signedEvent(overrides = {}) {
  const event = {
    id: eventId, type: "order.confirmed", createdAt: new Date(now).toISOString(),
    data: { orderId, status: "confirmed", chainId: 8453, tokenAddress: token,
      recipient, amountAtomic: "12500000", transactionHash: hash, confirmedBlock: "123", ...overrides },
  };
  const rawBody = Buffer.from(JSON.stringify(event));
  const timestamp = String(Math.floor(now / 1000));
  const signature = createHmac("sha256", secret).update(timestamp + ".").update(rawBody).digest("hex");
  return { rawBody, secret, now, expectedRecipient: recipient, headers: {
    "x-ajolopeso-timestamp": timestamp, "x-ajolopeso-event-id": eventId,
    "x-ajolopeso-event-type": "order.confirmed", "x-ajolopeso-signature": "sha256=" + signature,
  } };
}

test("converts only explicitly quoted USD totals without floating point", () => {
  assert.equal(usdToUsdcAtomic("12.50", "USD", "USD_USDC_1_TO_1"), "12500000");
  assert.equal(usdToUsdcAtomic("0.000001", "USD", "USD_USDC_1_TO_1"), "1");
  for (const args of [["12", "MXN", "USD_USDC_1_TO_1"], ["12", "USD", ""],
    ["0", "USD", "USD_USDC_1_TO_1"], ["1e2", "USD", "USD_USDC_1_TO_1"]]) {
    assert.throws(() => usdToUsdcAtomic(...args));
  }
});

test("queues only signed, matching Base USDC payments", async () => {
  let calls = 0;
  const pool = { async query(_sql, params) {
    calls++;
    assert.deepEqual(params, [orderId, hash, "12500000"]);
    return { rowCount: 1 };
  } };
  assert.equal((await queueWooPayment({ ...signedEvent(), pool })).queued, true);
  await assert.rejects(queueWooPayment({ ...signedEvent({ chainId: 1 }), pool }));
  await assert.rejects(queueWooPayment({ ...signedEvent({ recipient: "0x" + "22".repeat(20) }), pool }));
  await assert.rejects(queueWooPayment({ ...signedEvent(), secret: "b".repeat(32), pool }));
  await assert.rejects(queueWooPayment({ ...signedEvent(), pool: { query: async () => ({ rowCount: 0 }) } }));
  assert.equal(calls, 1);
});

test("recovery recognizes an already paid Woo order without paying twice", async () => {
  const queries = [];
  const client = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("SELECT *")) return { rowCount: 1, rows: [{
        ajolo_order_id: orderId, woo_order_id: "42", amount_atomic: "12500000", tx_hash: hash,
      }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  const methods = [];
  const config = { wooOrigin: "https://shop.example", wooKey: "key", wooSecret: "secret",
    quote: "USD_USDC_1_TO_1", fetchImpl: async (_url, init) => {
      methods.push(init.method);
      return new Response(JSON.stringify({ id: 42, status: "processing", total: "12.50",
        currency: "USD", payment_method: "ajolopeso", transaction_id: hash }));
    } };
  const result = await reconcileNextWooPayment({ config, pool: { connect: async () => client } });
  assert.equal(result.alreadyPaid, true);
  assert.deepEqual(methods, ["GET"]);
  assert.ok(queries.includes("COMMIT"));
});
