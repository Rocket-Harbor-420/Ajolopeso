import { createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const expectedTables = [
  "ajopeso_payment_control",
  "ajopeso_payment_control_audit",
  "ajopeso_merchants",
  "ajopeso_merchant_audit",
  "ajopeso_orders",
  "ajopeso_payment_events",
  "ajopeso_payment_transaction_claims",
];
const restoreOrder = [
  "ajopeso_payment_control",
  "ajopeso_merchants",
  "ajopeso_orders",
  "ajopeso_payment_control_audit",
  "ajopeso_merchant_audit",
  "ajopeso_payment_events",
  "ajopeso_payment_transaction_claims",
];

function decryptSnapshot(envelopeText, keyText) {
  if (Buffer.byteLength(envelopeText) > 12 * 1024 * 1024) throw new Error("backup_too_large");
  const envelope = JSON.parse(envelopeText.replace(/^\uFEFF/, ""));
  if (envelope.format !== "ajolopeso-encrypted-backup-v1" || envelope.algorithm !== "AES-256-GCM" ||
      !/^[A-Za-z0-9_-]{43}$/.test(keyText) || !/^[A-Za-z0-9_-]{16}$/.test(envelope.iv) ||
      typeof envelope.ciphertext !== "string" || !/^[A-Za-z0-9_-]+$/.test(envelope.ciphertext)) throw new Error("invalid_envelope");
  const key = Buffer.from(keyText, "base64url");
  const iv = Buffer.from(envelope.iv, "base64url");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64url");
  if (key.length !== 32 || iv.length !== 12 || ciphertext.length < 16) throw new Error("invalid_envelope");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(ciphertext.subarray(-16));
  const plaintext = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
  key.fill(0);
  try {
    const snapshot = JSON.parse(plaintext.toString("utf8"));
    if (snapshot.format !== "ajolopeso-merchant-api-backup-v1" || snapshot.chainId !== 8453 ||
        !snapshot.tables || Object.keys(snapshot.tables).length !== expectedTables.length ||
        Object.keys(snapshot.tables).some((table) => !expectedTables.includes(table))) throw new Error("invalid_snapshot");
    for (const table of expectedTables) {
      const rows = snapshot.tables[table];
      if (!Array.isArray(rows) || rows.length > 100000) throw new Error("invalid_table");
      for (const row of rows) {
        if (!row || typeof row !== "object" || Array.isArray(row) ||
            Object.values(row).some((value) => value !== null && !["string", "number"].includes(typeof value) || typeof value === "number" && !Number.isFinite(value))) {
          throw new Error("invalid_row");
        }
      }
    }
    const control = snapshot.tables.ajopeso_payment_control.find((row) => row.id === 1);
    if (snapshot.tables.ajopeso_payment_control.length !== 1 || !control || control.chain_id !== 8453 ||
        control.payment_mode !== "production" || control.token_decimals !== 6 ||
        control.token_address?.toLowerCase() !== "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913") throw new Error("invalid_payment_control");
    control.payments_paused = 1;
    return { snapshot, plaintext };
  } catch (error) {
    plaintext.fill(0);
    throw error;
  }
}

function sqlLiteral(value) {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  throw new Error("invalid_sql_value");
}

async function d1Query(accountId, databaseId, token, body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true || result.errors?.length) {
    throw new Error("d1_request_failed");
  }
  return result.result || [];
}

async function restoreToD1(snapshot, { accountId, databaseId, token }) {
  const tableResult = await d1Query(accountId, databaseId, token, {
    sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  });
  const tables = tableResult[0]?.results?.map((row) => row.name) || [];
  if (expectedTables.some((table) => !tables.includes(table))) throw new Error("target_schema_incomplete");

  const countQueries = expectedTables.map((table) => ({ sql: `SELECT COUNT(*) AS count FROM ${table}` }));
  const countsResult = await d1Query(accountId, databaseId, token, { batch: countQueries });
  const counts = Object.fromEntries(expectedTables.map((table, index) => [table, Number(countsResult[index]?.results?.[0]?.count)]));
  const expectedSeed = { ...counts, ajopeso_payment_control: 1 };
  if (expectedTables.some((table) => counts[table] !== expectedSeed[table])) throw new Error("target_not_empty_isolated_database_required");
  const seed = await d1Query(accountId, databaseId, token, {
    sql: "SELECT id, payment_mode, payments_paused, chain_id, lower(token_address) AS token_address, token_decimals FROM ajopeso_payment_control WHERE id = 1",
  });
  const current = seed[0]?.results?.[0];
  if (!current || current.payment_mode !== "production" || current.payments_paused !== 1 || current.chain_id !== 8453 ||
      current.token_address !== "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" || current.token_decimals !== 6) throw new Error("target_seed_not_paused_base_usdc");

  const statements = [{ sql: "DELETE FROM ajopeso_payment_control WHERE id = 1" }];
  for (const table of restoreOrder) {
    for (const row of snapshot.tables[table]) {
      const columns = Object.keys(row);
      if (!columns.length) throw new Error("invalid_row");
      const quotedColumns = columns.map((column) => `"${column.replaceAll('"', '""')}"`);
      statements.push({ sql: `INSERT INTO ${table} (${quotedColumns.join(",")}) VALUES (${columns.map((column) => sqlLiteral(row[column])).join(",")})` });
    }
  }
  // The REST endpoint accepts a batch payload. Confirm its failure/rollback behavior
  // against a disposable isolated D1 before relying on this as a recovery procedure.
  await d1Query(accountId, databaseId, token, { batch: statements });
  const verify = await d1Query(accountId, databaseId, token, { batch: countQueries });
  const restoredCounts = Object.fromEntries(expectedTables.map((table, index) => [table, Number(verify[index]?.results?.[0]?.count)]));
  for (const table of expectedTables) {
    if (restoredCounts[table] !== snapshot.tables[table].length) throw new Error("restored_row_count_mismatch");
  }
  const restoredControl = await d1Query(accountId, databaseId, token, {
    sql: "SELECT payments_paused, chain_id FROM ajopeso_payment_control WHERE id = 1",
  });
  const control = restoredControl[0]?.results?.[0];
  if (!control || control.payments_paused !== 1 || control.chain_id !== 8453) throw new Error("restored_control_invalid");
  return { restored: true, target: "isolated D1 only", chainId: 8453, paymentsPaused: true, rowCounts: restoredCounts };
}

async function readKeyFromStdin() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 256) throw new Error("invalid_key_input");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8").trim();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let plaintext;
  try {
    const [backupPath, ...extra] = process.argv.slice(2);
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!backupPath || extra.length || !/^[a-f0-9]{32}$/.test(accountId || "") ||
        !/^[a-f0-9-]{36}$/.test(databaseId || "") || !token || token.length < 20) throw new Error("invalid_configuration");
    const key = await readKeyFromStdin();
    const parsed = decryptSnapshot(await readFile(backupPath, "utf8"), key);
    key.replace(/./g, "\0");
    plaintext = parsed.plaintext;
    const result = await restoreToD1(parsed.snapshot, { accountId, databaseId, token });
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.stderr.write("D1 backup recovery failed. The target must be a separate empty D1 database; payments remain paused.\n");
    process.exitCode = 1;
  } finally {
    plaintext?.fill(0);
  }
}
