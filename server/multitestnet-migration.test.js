import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const legacySchema = `
  CREATE SCHEMA ajolopeso;
  CREATE TABLE ajolopeso.merchants (
    id text PRIMARY KEY,
    chain_id integer NOT NULL CONSTRAINT merchants_chain_id_check CHECK (chain_id = 421614)
  );
  CREATE TABLE ajolopeso.orders (
    id text PRIMARY KEY,
    chain_id integer NOT NULL CONSTRAINT orders_chain_id_check CHECK (chain_id = 421614)
  );
  CREATE TABLE ajolopeso.payment_transaction_claims (
    id text PRIMARY KEY,
    chain_id integer NOT NULL CONSTRAINT payment_transaction_claims_chain_id_check CHECK (chain_id = 421614)
  );
`;

const allowlistedTestnets = [97, 1952, 80002, 421614, 84532, 11155111, 5042002];
const chainTables = ["merchants", "orders", "payment_transaction_claims"];

test("multitestnet migration upgrades legacy schema idempotently and keeps mainnet blocked", async () => {
  const db = new PGlite();
  try {
    await db.exec(legacySchema);
    const migration = await readFile(new URL("../schema/merchant-multitestnet-migration.sql", import.meta.url), "utf8");

    await db.exec(migration);
    await db.exec(migration);

    for (const table of chainTables) {
      for (const chainId of allowlistedTestnets) {
        await db.query(`INSERT INTO ajolopeso.${table} (id, chain_id) VALUES ($1, $2)`, [`${table}-${chainId}`, chainId]);
      }
      await assert.rejects(
        db.query(`INSERT INTO ajolopeso.${table} (id, chain_id) VALUES ($1, $2)`, [`${table}-mainnet`, 1]),
        /check constraint/i,
      );
    }
  } finally {
    await db.close();
  }
});

test("Base production migration adds only Base mainnet while other unapproved mainnets stay blocked", async () => {
  const db = new PGlite();
  try {
    await db.exec(legacySchema);
    const testnetMigration = await readFile(new URL("../schema/merchant-multitestnet-migration.sql", import.meta.url), "utf8");
    const productionMigration = await readFile(new URL("../schema/merchant-base-production-migration.sql", import.meta.url), "utf8");
    await db.exec(testnetMigration);
    await db.exec(productionMigration);
    await db.exec(productionMigration);

    for (const table of chainTables) {
      await db.query(`INSERT INTO ajolopeso.${table} (id, chain_id) VALUES ($1, $2)`, [`${table}-base-mainnet`, 8453]);
      await assert.rejects(
        db.query(`INSERT INTO ajolopeso.${table} (id, chain_id) VALUES ($1, $2)`, [`${table}-ethereum-mainnet`, 1]),
        /check constraint/i,
      );
      await assert.rejects(
        db.query(`INSERT INTO ajolopeso.${table} (id, chain_id) VALUES ($1, $2)`, [`${table}-polygon-mainnet`, 137]),
        /check constraint/i,
      );
    }
  } finally {
    await db.close();
  }
});
