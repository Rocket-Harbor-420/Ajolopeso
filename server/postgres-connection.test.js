import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { postgresConnectionOptions } from "./postgres-connection.js";

const production = (query = "") => ({
  DATABASE_URL: `postgresql://merchant:example@db.example/ajolopeso${query}`,
  PAYMENT_MODE: "production", PG_SSL: "verify",
});

test("production keeps explicit certificate verification after pg parses the URL", () => {
  for (const query of ["", "?sslmode=verify-full", "?application_name=ajolopeso&sslmode=verify-full"]) {
    const client = new pg.Client(postgresConnectionOptions(production(query)));
    assert.deepEqual(client.connectionParameters.ssl, { rejectUnauthorized: true });
  }
});

test("production rejects TLS downgrades and URL overrides before connecting", () => {
  for (const query of ["?sslmode=disable", "?sslmode=no-verify", "?sslmode=require", "?sslmode=verify-ca",
    "?sslmode=verify-full&uselibpqcompat=true", "?ssl=false", "?sslrootcert=other.pem",
    "?sslmode=verify-full&SSLMODE=disable", "?host=other.example"]) {
    assert.throws(() => postgresConnectionOptions(production(query)), /DATABASE_URL/);
  }
  assert.throws(() => postgresConnectionOptions({ ...production(), PG_SSL: "disable" }), /PG_SSL=verify/);
});

test("plaintext is limited to an explicitly isolated non-production configuration", () => {
  const options = postgresConnectionOptions({ DATABASE_URL: "postgres://u:p@127.0.0.1/db?sslmode=disable", PG_SSL: "disable", PAYMENT_MODE: "testnet" });
  assert.equal(new pg.Client(options).connectionParameters.ssl, false);
  assert.throws(() => postgresConnectionOptions({ ...production("?sslmode=disable"), PG_SSL: "disable" }));
});
