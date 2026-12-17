import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

test("a Base receipt cannot credit two payment routes or a refund", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE ajopeso_payment_transaction_claims(transaction_hash TEXT PRIMARY KEY, order_id TEXT);
      CREATE TABLE ajopeso_refund_requests(id TEXT PRIMARY KEY, transaction_hash TEXT);
      CREATE TABLE production_payment_orders(id TEXT PRIMARY KEY, transaction_hash TEXT);
      INSERT INTO ajopeso_refund_requests VALUES ('refund', NULL);
      INSERT INTO production_payment_orders VALUES ('new', NULL);
    `);
    db.exec(readFileSync(new URL("../drizzle/0014_shared_transaction_claims.sql", import.meta.url), "utf8")
      .replaceAll("--> statement-breakpoint", ""));
    const hash = "0x" + "a".repeat(64);
    db.prepare("UPDATE production_payment_orders SET transaction_hash=? WHERE id='new'").run(hash);
    assert.throws(() => db.prepare("INSERT OR IGNORE INTO ajopeso_payment_transaction_claims VALUES (?,?)")
      .run(hash.toUpperCase(), "old"), /transaction_already_claimed/);
    assert.throws(() => db.prepare("UPDATE ajopeso_refund_requests SET transaction_hash=? WHERE id='refund'")
      .run(hash), /transaction_already_claimed/);
    const other = "0x" + "b".repeat(64);
    db.prepare("INSERT INTO ajopeso_payment_transaction_claims VALUES (?,?)").run(other, "old");
    assert.throws(() => db.prepare("UPDATE production_payment_orders SET transaction_hash=? WHERE id='new'")
      .run(other), /transaction_already_claimed/);
    db.prepare("DELETE FROM ajopeso_payment_transaction_claims WHERE transaction_hash=?").run(other);
    assert.equal(db.prepare("SELECT count(*) AS n FROM base_transaction_registry WHERE transaction_hash=?").get(other).n, 0);
    assert.equal(db.prepare("SELECT transaction_hash FROM production_payment_orders WHERE id='new'").get().transaction_hash, hash);
  } finally { db.close(); }
});
