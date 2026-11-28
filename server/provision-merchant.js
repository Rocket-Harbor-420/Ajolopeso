import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";

function requiredArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0 || !process.argv[index + 1]) throw new Error(`--${name} is required.`);
  return process.argv[index + 1];
}

function address(value, name) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) throw new Error(`--${name} must be a 20-byte EVM address.`);
  return value.toLowerCase();
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const name = requiredArg("name").trim();
const tokenAddress = address(requiredArg("token-address"), "token-address");
const recipient = address(requiredArg("recipient"), "recipient");
const origins = requiredArg("origins").split(",").map((item) => {
  const parsed = new URL(item.trim());
  if (parsed.protocol !== "https:" || parsed.origin !== item.trim()) throw new Error("Each origin must be an exact HTTPS origin.");
  return parsed.origin;
});
if (!name || name.length > 120 || origins.length > 20) throw new Error("Merchant name or origin list is invalid.");

const apiKey = `ajop_${randomBytes(32).toString("base64url")}`;
const apiKeyHash = createHash("sha256").update(apiKey, "utf8").digest("hex");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});

try {
  await pool.query(
    `INSERT INTO ajolopeso.merchants
       (id, name, api_key_sha256, chain_id, token_address, recipient, allowed_origins)
     VALUES ($1, $2, $3, 421614, $4, $5, $6)`,
    [randomUUID(), name, apiKeyHash, tokenAddress, recipient, origins],
  );
  process.stdout.write(`${JSON.stringify({ merchant: name, api_key_once: apiKey })}\n`);
  process.stderr.write("Store this key in the merchant server's secret manager. It cannot be recovered from the database.\n");
} finally {
  await pool.end();
}
