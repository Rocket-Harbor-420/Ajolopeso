import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { consumeAjolopesoWebhook } from "./reference-webhook-consumer.mjs";

const now = 1797076800000;
const timestamp = String(Math.floor(now / 1000));
const secret = "reference-consumer-webhook-test-secret-32bytes";
const event = {
  id: "c6e74b6b-2e75-4bd8-8108-52b6ed34949c",
  type: "order.confirmed",
  createdAt: "2026-12-12T12:00:00.000Z",
  data: {
    orderId: "3a79db92-7ca1-4b1e-8e0d-ccdd7f46b946", status: "confirmed", chainId: 8453,
    tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    recipient: "0x556cA364EA9512fca9E501349630EfF15f16B9a9", amountAtomic: "2500000",
    transactionHash: `0x${"a".repeat(64)}`, confirmedBlock: "12345",
  },
};

function request(payload = event) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  const signature = createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");
  return { rawBody, headers: {
    "x-ajolopeso-timestamp": timestamp,
    "x-ajolopeso-event-id": payload.id,
    "x-ajolopeso-event-type": payload.type,
    "x-ajolopeso-signature": `sha256=${signature}`,
  } };
}

async function fixture(t) {
  const db = new PGlite();
  await db.exec(await readFile(new URL("./reference-webhook-schema.sql", import.meta.url), "utf8"));
  const pool = { async connect() { return { query: (...args) => db.query(...args), release() {} }; } };
  t.after(() => db.close());
  return { db, pool };
}

test("queues verified event once and deduplicates the exact retry", async (t) => {
  const { db, pool } = await fixture(t);
  const input = { ...request(), secret, pool, now };
  const first = await consumeAjolopesoWebhook(input);
  const retry = await consumeAjolopesoWebhook(input);
  assert.equal(first.reason, "queued_for_fulfillment");
  assert.equal(first.duplicate, false);
  assert.equal(retry.reason, "event_already_recorded");
  assert.equal(retry.duplicate, true);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM ajopeso_webhook_receipts")).rows[0].count, 1);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM ajopeso_fulfillment_outbox")).rows[0].count, 1);
});

test("does not queue a second fulfillment for the same order under a different event id", async (t) => {
  const { db, pool } = await fixture(t);
  await consumeAjolopesoWebhook({ ...request(), secret, pool, now });
  const replayEvent = { ...event, id: "0e19d638-81df-4dc1-ade7-6d97f47b1754" };
  const result = await consumeAjolopesoWebhook({ ...request(replayEvent), secret, pool, now });
  assert.equal(result.reason, "order_already_queued");
  assert.equal(result.duplicate, true);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM ajopeso_fulfillment_outbox")).rows[0].count, 1);
});

test("rejects forged requests before inserting a receipt", async (t) => {
  const { db, pool } = await fixture(t);
  const bad = request();
  bad.headers["x-ajolopeso-signature"] = `sha256=${"0".repeat(64)}`;
  await assert.rejects(consumeAjolopesoWebhook({ ...bad, secret, pool, now }), /signature verification failed/);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM ajopeso_webhook_receipts")).rows[0].count, 0);
});
