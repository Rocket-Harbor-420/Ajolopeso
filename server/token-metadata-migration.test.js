import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("token display metadata migration is additive, idempotent and bounded", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA ajolopeso;
      CREATE TABLE ajolopeso.merchants (id text PRIMARY KEY);
      CREATE TABLE ajolopeso.orders (id text PRIMARY KEY);`);
    const migration = await readFile(new URL("../schema/merchant-token-metadata-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);

    for (const table of ["merchants", "orders"]) {
      const columns = await db.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='ajolopeso' AND table_name=$1",
        [table],
      );
      assert.ok(columns.rows.some((row) => row.column_name === "token_symbol"));
      assert.ok(columns.rows.some((row) => row.column_name === "token_decimals"));
    }
    await db.query("INSERT INTO ajolopeso.merchants (id, token_symbol, token_decimals) VALUES ('ok','TST',18)");
    await assert.rejects(db.query("INSERT INTO ajolopeso.merchants (id, token_symbol, token_decimals) VALUES ('bad-symbol','FAKE SYMBOL',18)"), /check constraint/i);
    await assert.rejects(db.query("INSERT INTO ajolopeso.orders (id, token_decimals) VALUES ('bad-decimals',37)"), /check constraint/i);
  } finally {
    await db.close();
  }
});
