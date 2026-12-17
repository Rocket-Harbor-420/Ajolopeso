import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";

const directory = new URL("../drizzle/", import.meta.url);
const migrations = readdirSync(directory).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
const apply = (db, name) => db.exec(readFileSync(new URL(name, directory), "utf8"));

test("all D1 migrations apply in order to a fresh SQLite database", () => {
  const db = new DatabaseSync(":memory:");
  try {
    assert.deepEqual(migrations.map(name => Number(name.slice(0, 4))),
      Array.from({ length: migrations.length }, (_, index) => index + 1));
    for (const name of migrations) apply(db, name);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.equal(db.prepare("SELECT payments_paused FROM ajopeso_payment_control WHERE id=1").get().payments_paused, 1);
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='base_transaction_registry'").get());
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='ajopeso_recipient_proof_unique'").get());
  } finally { db.close(); }
});

test("recipient proof migration preserves legacy merchants without implicitly verifying them", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of migrations.filter(name => Number(name.slice(0, 4)) < 15)) apply(db, name);
    const insert = db.prepare(`INSERT INTO ajopeso_merchants
      (id,name,api_key_sha256,chain_id,token_address,token_symbol,token_decimals,recipient,allowed_origins,created_at)
      VALUES (?,?,?,8453,?,'USDC',6,?,'[]',?)`);
    const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const recipient = "0x" + "11".repeat(20);
    insert.run("legacy-1", "Legacy One", "a".repeat(64), token, recipient, "2026-12-17T00:00:00Z");
    insert.run("legacy-2", "Legacy Two", "b".repeat(64), token, recipient, "2026-12-17T00:00:00Z");
    apply(db, migrations.find(name => name.startsWith("0015_")));
    const rows = db.prepare("SELECT id,recipient,recipient_proof_sha256,recipient_verified_at,recipient_verified_address FROM ajopeso_merchants ORDER BY id").all();
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(row.recipient, recipient);
      assert.equal(row.recipient_proof_sha256, null);
      assert.equal(row.recipient_verified_at, null);
      assert.equal(row.recipient_verified_address, null);
    }
    const update = db.prepare("UPDATE ajopeso_merchants SET recipient_proof_sha256=? WHERE id=?");
    update.run("c".repeat(64), "legacy-1");
    assert.throws(() => update.run("c".repeat(64), "legacy-2"), /UNIQUE constraint failed/);
    assert.equal(db.prepare("SELECT payments_paused FROM ajopeso_payment_control WHERE id=1").get().payments_paused, 1);
  } finally { db.close(); }
});

