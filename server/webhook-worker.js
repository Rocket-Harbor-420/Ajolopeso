import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { createPostgresStore } from "./postgres-store.js";
import { decodeWebhookEncryptionKey, decryptWebhookSecret, deliverSignedWebhook } from "./webhooks.js";
import { loadRuntimeSecretFiles } from "./runtime-secret-files.js";

await loadRuntimeSecretFiles();

for (const key of ["DATABASE_URL", "WEBHOOK_ENCRYPTION_KEY"]) {
  if (!process.env[key]) throw new Error(`${key} is required.`);
}
const encryptionKey = decodeWebhookEncryptionKey(process.env.WEBHOOK_ENCRYPTION_KEY);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.WEBHOOK_DB_POOL_SIZE || 2),
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});
const store = createPostgresStore(pool);
const workerId = randomUUID();
const pollMs = Math.max(1000, Number(process.env.WEBHOOK_POLL_MS || 5000));
let stopped = false;

function safeErrorCode(error) {
  const message = String(error?.message || "");
  if (/resolves to a non-public|public HTTPS hostname/i.test(message)) return "destination_rejected";
  if (/timed out/i.test(message)) return "delivery_timeout";
  if (/exceeded 32 KiB/i.test(message)) return "payload_too_large";
  return "delivery_transport_error";
}

async function deliverBatch() {
  const rows = await store.claimDueWebhookDeliveries({ workerId, limit: 10, leaseSeconds: 120 });
  for (const row of rows) {
    let httpStatus = null;
    let errorCode = null;
    try {
      const secret = decryptWebhookSecret(row.signing_secret_ciphertext, encryptionKey, `ajop-webhook:v1:${row.merchant_id}:${row.endpoint_id}`);
      const result = await deliverSignedWebhook({
        url: row.url,
        secret,
        eventId: row.id,
        eventType: row.event_type,
        payload: row.payload,
      });
      httpStatus = result.statusCode;
      if (result.delivered) {
        const completed = await store.completeWebhookDelivery({ deliveryId: row.id, workerId, httpStatus });
        process.stdout.write(`${JSON.stringify({ eventId: row.id, outcome: completed ? "delivered" : "lease_lost", httpStatus })}\n`);
        continue;
      }
      errorCode = `http_${httpStatus}`;
    } catch (error) {
      errorCode = safeErrorCode(error);
    }
    const retryable = httpStatus === null || httpStatus === 0 || httpStatus === 408 || httpStatus === 429 || httpStatus >= 500;
    const delay = retryable ? Math.min(3600, 15 * (2 ** Math.min(row.attempts, 8))) : 3600;
    const result = await store.failWebhookDelivery({
      deliveryId: row.id,
      workerId,
      httpStatus,
      errorCode,
      retryDelaySeconds: delay,
      maxAttempts: retryable ? 10 : 1,
    });
    process.stderr.write(`${JSON.stringify({ eventId: row.id, outcome: result?.status || "lease_lost", attempts: result?.attempts ?? null, httpStatus, errorCode })}\n`);
  }
  return rows.length;
}

async function pause(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function shutdown() {
  stopped = true;
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

try {
  while (!stopped) {
    try {
      const count = await deliverBatch();
      if (count === 0) await pause(pollMs);
    } catch (error) {
      process.stderr.write(`${JSON.stringify({ outcome: "poll_failed", errorCode: safeErrorCode(error) })}\n`);
      await pause(pollMs);
    }
  }
} finally {
  await pool.end();
}
