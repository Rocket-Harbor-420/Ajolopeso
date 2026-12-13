import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { rotateMerchantApiKey } from "./merchant-api-key-rotation.js";

function requiredArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0 || !process.argv[index + 1]) throw new Error(`--${name} is required.`);
  return process.argv[index + 1];
}

const merchantId = requiredArg("merchant-id");
const apiKey = readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (!/^ajop_[A-Za-z0-9_-]{40,64}$/.test(apiKey)) throw new Error("stdin must contain one valid Ajolopeso API key.");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");

const apiKeyHash = createHash("sha256").update(apiKey, "utf8").digest("hex");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});

try {
  const result = await rotateMerchantApiKey(pool, { merchantId, apiKeyHash });
  if (!result.found) {
    process.stderr.write("Merchant not found; no key was rotated.\n");
    process.exitCode = 1;
  } else {
    process.stdout.write(`${JSON.stringify({ merchantId, rotated: true, revokedSessions: result.revokedSessions })}\n`);
  }
} finally {
  await pool.end();
}
