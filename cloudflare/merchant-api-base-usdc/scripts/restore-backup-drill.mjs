import { createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const tables = [
  "ajopeso_payment_control", "ajopeso_payment_control_audit",
  "ajopeso_merchants", "ajopeso_merchant_staff", "ajopeso_merchant_staff_audit", "ajopeso_merchant_audit", "ajopeso_orders", "ajopeso_order_context",
  "ajopeso_payment_events", "ajopeso_payment_transaction_claims",
  "ajopeso_webhook_endpoints", "ajopeso_webhook_deliveries",
  "ajopeso_refund_requests", "ajopeso_accounting_entries",
  "ajopeso_router_scan", "ajopeso_router_scan_issues", "ajopeso_router_scan_resolutions", "ajopeso_pilot_orders",
  "production_payment_control", "production_payment_control_audit", "production_payment_orders", "base_transaction_registry",
];
const migrations = [
  "0001_payment_control.sql", "0002_correct_seed_timestamp.sql",
  "0003_merchant_orders.sql", "0004_rate_limits.sql", "0005_webhooks.sql", "0006_refunds.sql", "0007_accounting.sql", "0008_merchant_staff.sql", "0009_invoice_router.sql", "0010_router_reconciliation.sql",
  "0011_router_issue_resolutions.sql", "0012_scoped_pilot.sql",
  "0013_production_payment_orders.sql", "0014_shared_transaction_claims.sql", "0015_recipient_proof.sql", "0016_shared_rpc_health.sql", "0017_order_context.sql",
];

// All restored data stays in an isolated, in-memory database.
export async function restoreBackup(envelopeText, keyText) {
  if (Buffer.byteLength(envelopeText) > 12 * 1024 * 1024) throw new Error("backup_too_large");
  const envelope = JSON.parse(envelopeText.replace(/^\uFEFF/, ""));
  if (envelope.format !== "ajolopeso-encrypted-backup-v1" || envelope.algorithm !== "AES-256-GCM" ||
      !/^[A-Za-z0-9_-]{43}$/.test(keyText) || !/^[A-Za-z0-9_-]{16}$/.test(envelope.iv) ||
      typeof envelope.ciphertext !== "string" || !/^[A-Za-z0-9_-]+$/.test(envelope.ciphertext)) {
    throw new Error("invalid_envelope");
  }
  const key = Buffer.from(keyText, "base64url");
  const iv = Buffer.from(envelope.iv, "base64url");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64url");
  if (key.length !== 32 || iv.length !== 12 || ciphertext.length < 16) throw new Error("invalid_envelope");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(ciphertext.subarray(-16));
  const plaintext = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
  const snapshot = JSON.parse(plaintext.toString("utf8"));
  if (snapshot.format !== "ajolopeso-merchant-api-backup-v1" || snapshot.chainId !== 8453 ||
      !snapshot.tables || Object.keys(snapshot.tables).some((name) => !tables.includes(name))) {
    throw new Error("invalid_snapshot");
  }
  // Atomic snapshots have always included these tables. Treating an absent
  // table as empty would hide lost records even when decryption succeeds.
  const atomicBaseline = [
    "ajopeso_payment_control", "ajopeso_payment_control_audit", "ajopeso_merchants",
    "ajopeso_merchant_staff", "ajopeso_merchant_staff_audit", "ajopeso_merchant_audit",
    "ajopeso_orders", "ajopeso_payment_events", "ajopeso_payment_transaction_claims",
    "ajopeso_webhook_endpoints", "ajopeso_webhook_deliveries",
    "ajopeso_refund_requests", "ajopeso_accounting_entries",
  ];
  const atomicBaselineVerified = snapshot.consistency === "atomic-d1-batch";
  if (atomicBaselineVerified && !atomicBaseline.every(name => Array.isArray(snapshot.tables[name]))) {
    throw new Error("incomplete_atomic_backup");
  }
  const routerTables = ["ajopeso_router_scan", "ajopeso_router_scan_issues", "ajopeso_router_scan_resolutions"];
  if (routerTables.some(name => Object.hasOwn(snapshot.tables, name)) &&
      !routerTables.every(name => Array.isArray(snapshot.tables[name]))) throw new Error("partial_router_backup");
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    for (const migration of migrations) db.exec(await readFile(new URL(`../drizzle/${migration}`, import.meta.url), "utf8"));
    const productionTables = ["production_payment_control", "production_payment_control_audit", "production_payment_orders", "base_transaction_registry"];
    const productionCoverage = productionTables.every(table => Array.isArray(snapshot.tables[table]));
    // These tables were introduced after the original atomic format.
    // Legacy restores remain inspectable, but cannot pass current production acceptance.
    const currentCommercialCoverage = atomicBaselineVerified && productionCoverage &&
      ["ajopeso_order_context", "ajopeso_pilot_orders"].every(table => Array.isArray(snapshot.tables[table]));
    const capturedOptionalTables = [...routerTables, "ajopeso_order_context", "ajopeso_pilot_orders"]
      .filter(table => Object.hasOwn(snapshot.tables, table));

    if (!productionCoverage && productionTables.some(table => Object.hasOwn(snapshot.tables, table))) throw new Error("partial_production_backup");
    // Restore the captured registry once, then verify it against every payment
    // route. Insert triggers would otherwise claim the same hashes twice.
    const triggers = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND name IN ('base_claim_merchant','base_release_unused_merchant','base_claim_refund','base_claim_production')").all();
    if (triggers.length !== 4) throw new Error("missing_claim_triggers");
    for (const trigger of triggers) db.exec(`DROP TRIGGER ${trigger.name}`);
    db.exec("BEGIN; PRAGMA defer_foreign_keys = ON; DELETE FROM ajopeso_payment_control;");
    const rowCounts = {};
    for (const table of tables) {
      const rows = snapshot.tables[table] ?? (productionTables.includes(table) || table.startsWith("ajopeso_webhook_") || table.startsWith("ajopeso_router_scan") || table === "ajopeso_pilot_orders" || table === "ajopeso_order_context" || table === "ajopeso_refund_requests" || table === "ajopeso_accounting_entries" || table.startsWith("ajopeso_merchant_staff") ? [] : undefined);
      if (!Array.isArray(rows) || rows.length > 100000) throw new Error("invalid_table");
      const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name);
      const insert = db.prepare(`INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`);
      for (const row of rows) {
        if (!row || typeof row !== "object") throw new Error("invalid_row");
        // Older snapshots predate the optional router. They remain direct payments.
        const restored = table === "ajopeso_orders" ? { payment_method: "direct", router_address: null, router_runtime_sha256: null, ...row }
          : table === "ajopeso_merchants" ? { recipient_proof_sha256: null, recipient_verified_at: null, recipient_verified_address: null, ...row } : row;
        if (Object.keys(restored).some((column) => !columns.includes(column)) ||
            columns.some((column) => !Object.hasOwn(restored, column))) throw new Error("invalid_row");
        insert.run(...columns.map((column) => restored[column]));
      }
      rowCounts[table] = rows.length;
    }
    const expectedClaims = `SELECT lower(transaction_hash) AS transaction_hash, 'merchant' AS owner_type, order_id AS owner_id FROM ajopeso_payment_transaction_claims
      UNION ALL SELECT lower(transaction_hash), 'refund', id FROM ajopeso_refund_requests WHERE transaction_hash IS NOT NULL
      UNION ALL SELECT lower(transaction_hash), 'production', id FROM production_payment_orders WHERE transaction_hash IS NOT NULL`;
    if (!productionCoverage) {
      // Older snapshots did not capture a registry. Reconstruct it from the
      // captured routes, rejecting duplicate hashes through the primary key.
      db.exec(`INSERT INTO base_transaction_registry ${expectedClaims}`);
    }
    const missing = db.prepare(`SELECT * FROM (${expectedClaims}) EXCEPT SELECT * FROM base_transaction_registry`).all();
    const extra = db.prepare(`SELECT * FROM base_transaction_registry EXCEPT SELECT * FROM (${expectedClaims})`).all();
    const duplicate = db.prepare(`SELECT transaction_hash FROM (${expectedClaims}) GROUP BY transaction_hash HAVING count(*) > 1`).all();
    if (missing.length || extra.length || duplicate.length) throw new Error("inconsistent_shared_claims");
    const invalidProduction = db.prepare(`SELECT count(*) AS total FROM production_payment_orders
      WHERE (status='confirmed' AND (transaction_hash IS NULL OR payer IS NULL OR block_number IS NULL OR confirmed_at IS NULL))
         OR (status='pending' AND transaction_hash IS NOT NULL)`).get().total;
    if (invalidProduction) throw new Error("inconsistent_payment_records");
    for (const trigger of triggers) db.exec(trigger.sql);
    db.exec("COMMIT");
    if (db.prepare("PRAGMA foreign_key_check").all().length) throw new Error("foreign_key_check_failed");
    // Older snapshots were collected per table. Check all snapshots even when
    // the encryption tag and declared transaction consistency are valid.
    const inconsistentOrders = db.prepare(`SELECT COUNT(*) AS total FROM ajopeso_orders o
      LEFT JOIN ajopeso_payment_transaction_claims c ON c.order_id=o.id
      WHERE o.status='confirmed' AND (o.transaction_hash IS NULL OR o.submitted_transaction_hash IS NOT o.transaction_hash
        OR o.payer_address IS NULL OR o.confirmed_block IS NULL OR o.confirmed_at IS NULL
        OR c.transaction_hash IS NOT o.transaction_hash OR c.chain_id IS NOT o.chain_id OR c.block_number IS NOT o.confirmed_block
        OR NOT EXISTS (SELECT 1 FROM ajopeso_payment_events e WHERE e.order_id=o.id
          AND e.event_type='order.confirmed' AND e.transaction_hash=o.transaction_hash))`).get().total;
    const inconsistentClaims = db.prepare(`SELECT COUNT(*) AS total FROM ajopeso_payment_transaction_claims c
      JOIN ajopeso_orders o ON o.id=c.order_id WHERE o.status<>'confirmed' OR o.transaction_hash IS NOT c.transaction_hash`).get().total;
    if (inconsistentOrders || inconsistentClaims) throw new Error("inconsistent_payment_records");
    const control = db.prepare("SELECT payments_paused, chain_id FROM ajopeso_payment_control WHERE id = 1").get();
    if (!control || control.chain_id !== 8453) throw new Error("missing_control");
    return { restored: true, isolated: true, chainId: control.chain_id, paymentsPaused: control.payments_paused === 1,
      consistency: snapshot.consistency, atomicBaselineVerified, productionCoverage, currentCommercialCoverage, capturedOptionalTables, integrity: { foreignKeys: true, paymentClaims: true, confirmedEvents: true, sharedRegistry: true }, rowCounts };
  } finally {
    db.close();
    key.fill(0);
    plaintext.fill(0);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error("missing_file");
    let key = "";
    for await (const chunk of process.stdin) key += chunk.toString("utf8");
    const result = await restoreBackup(await readFile(process.argv[2], "utf8"), key.trim());
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch {
    process.stderr.write("Backup restore drill failed. No plaintext was written.\n");
    process.exitCode = 1;
  }
}
