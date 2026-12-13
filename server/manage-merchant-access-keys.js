import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { createMerchantAccessKey, listMerchantAccessKeys, revokeMerchantAccessKey } from "./merchant-access-keys-store.js";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required.`);
  return process.argv[i + 1];
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const action = arg("action");
const merchantId = arg("merchant-id");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});

try {
  if (action === "add") {
    const label = arg("label");
    const role = arg("role");
    const apiKey = readFileSync(0, "utf8").replace(/\r?\n$/, "");
    if (!/^ajop_[A-Za-z0-9_-]{40,64}$/.test(apiKey)) throw new Error("stdin must contain one valid Ajolopeso API key.");
    const result = await createMerchantAccessKey(pool, {
      id: randomUUID(), merchantId, label, role,
      apiKeyHash: createHash("sha256").update(apiKey, "utf8").digest("hex"),
    });
    process.stdout.write(`${JSON.stringify({ merchantId, accessKeyId: result.id, label: result.label, role, created: true })}\n`);
  } else if (action === "list") {
    process.stdout.write(`${JSON.stringify(await listMerchantAccessKeys(pool, { merchantId }))}\n`);
  } else if (action === "revoke") {
    const keyId = arg("key-id");
    const result = await revokeMerchantAccessKey(pool, { merchantId, keyId });
    process.stdout.write(`${JSON.stringify({ merchantId, accessKeyId: keyId, revoked: result.found, revokedSessions: result.revokedSessions })}\n`);
  } else {
    throw new Error("--action must be add, list, or revoke.");
  }
} finally {
  await pool.end();
}
