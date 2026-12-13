import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { Pool } from "pg";
import { decodeWebhookEncryptionKey, encryptWebhookSecret, validateWebhookDestination } from "./webhooks.js";

function argument(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? null : process.argv[index + 1] || null;
}

const merchantId = argument("--merchant-id");
const endpointValue = argument("--url");
if (!merchantId || !endpointValue) throw new Error("Usage: npm run webhooks:register -- --merchant-id <id> --url <https-url>");
for (const name of ["DATABASE_URL", "WEBHOOK_ENCRYPTION_KEY", "WEBHOOK_SIGNING_SECRET"]) {
  if (!process.env[name]) throw new Error(`${name} must come from the operator-controlled secret manager.`);
}

const secret = process.env.WEBHOOK_SIGNING_SECRET;
if (Buffer.byteLength(secret, "utf8") < 32) throw new Error("WEBHOOK_SIGNING_SECRET must contain at least 32 bytes.");
const url = await validateWebhookDestination(endpointValue, lookup);
const encryptionKey = decodeWebhookEncryptionKey(process.env.WEBHOOK_ENCRYPTION_KEY);
const id = randomUUID();
const encryptedSecret = encryptWebhookSecret(secret, encryptionKey, `ajop-webhook:v1:${merchantId}:${id}`);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});

try {
  await pool.query(
    `INSERT INTO ajolopeso.webhook_endpoints (id, merchant_id, url, signing_secret_ciphertext, event_types)
     VALUES ($1, $2, $3, $4, ARRAY['order.confirmed']::text[])`,
    [id, merchantId, url.toString(), encryptedSecret],
  );
  process.stdout.write(`${JSON.stringify({ endpointId: id, events: ["order.confirmed"], active: true, signingSecret: "stored-encrypted; not returned" })}\n`);
} finally {
  await pool.end();
}
