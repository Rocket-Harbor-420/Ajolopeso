import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { postgresConnectionOptions } from "./postgres-connection.js";
import { loadRuntimeSecretFiles } from "./runtime-secret-files.js";
import { verifyRecipientProof } from "./merchant-recipient-proof.js";

// Reverify an existing merchant after migration. The operator signs the message
// in their wallet; this command never accepts keys or broadcasts transactions.
const [merchantId, proofFile] = process.argv.slice(2);
if (!merchantId || !proofFile) throw new Error("Pass merchant ID and recipient proof JSON file.");
const proof = JSON.parse(await readFile(proofFile, "utf8"));
await loadRuntimeSecretFiles();
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const pool = new Pool({ ...postgresConnectionOptions(), max: 1, connectionTimeoutMillis: 5000 });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const result = await client.query("SELECT name, chain_id, token_address, recipient, allowed_origins FROM ajolopeso.merchants WHERE id = $1 AND disabled_at IS NULL FOR UPDATE", [merchantId]);
  const row = result.rows[0];
  if (!row) throw new Error("Active merchant not found.");
  const verified = await verifyRecipientProof({ name: row.name, chainId: row.chain_id, tokenAddress: row.token_address,
    recipient: row.recipient, origins: row.allowed_origins }, proof);
  await client.query("UPDATE ajolopeso.merchants SET recipient_proof_sha256=$2, recipient_verified_at=$3, recipient_verified_address=$4 WHERE id=$1",
    [merchantId, verified.messageSha256, verified.verifiedAt, row.recipient.toLowerCase()]);
  await client.query("COMMIT");
  console.log(JSON.stringify({ merchantId, recipient: row.recipient, verifiedAt: verified.verifiedAt, messageSha256: verified.messageSha256 }));
} catch (error) {
  try { await client.query("ROLLBACK"); } catch {}
  throw error;
} finally { client.release(); await pool.end(); }
