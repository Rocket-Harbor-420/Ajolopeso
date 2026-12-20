import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { handleRequest } from "../src/index.js";

async function createDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = new URL("../drizzle/", import.meta.url);
  for (const file of (await readdir(dir)).filter(name => name.endsWith(".sql")).sort()) {
    sqlite.exec(await readFile(new URL(file, dir), "utf8"));
  }
  return {
    sqlite,
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first() { return sqlite.prepare(sql).get(...args) ?? null; },
        all() { return { results: sqlite.prepare(sql).all(...args) }; },
        run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }; },
      };
    },
  };
}

function environment(db) {
  return {
    AJOLPESO_PAYMENT_DB: db,
    AJOLPESO_PAYMENT_BACKUPS: { put() {}, list() {} },
    BACKUP_ENCRYPTION_KEY: "A".repeat(43),
    OPERATIONS_BEARER_TOKEN: "o".repeat(40),
    CUSTOMER_TOKEN_HMAC_SECRET: "c".repeat(40),
    RATE_LIMIT_HMAC_SECRET: "r".repeat(40),
    PAYMENT_MODE: "production",
    PRODUCTION_PAYMENTS_ENABLED: "true",
    MIN_CONFIRMATIONS: "2",
    BASE_MAINNET_RPC_URL: "https://first.example/rpc",
    BASE_MAINNET_RPC_FALLBACK_URL: "https://second.example/rpc",
  };
}

test("optional third provider restores readiness only with two healthy RPCs", async () => {
  const db = await createDatabase();
  const env = environment(db);
  env.BASE_MAINNET_RPC_SECOND_FALLBACK_URL = "https://third.example/rpc";
  let stale = new Set(["second.example"]);
  env.FETCH = async (url, options) => {
    const checks = JSON.parse(options.body);
    const timestamp = Math.floor(Date.now() / 1000) - (stale.has(new URL(url).hostname) ? 1801 : 0);
    return Response.json(checks.map(({ id, method }) => ({ id, jsonrpc: "2.0",
      result: method === "eth_chainId" ? "0x2105" : method === "eth_getCode" ? "0x6001"
        : method === "eth_call" ? "0x06" : { number: "0x64", hash: "0x" + "11".repeat(32),
          timestamp: "0x" + timestamp.toString(16) },
    })));
  };
  try {
    const read = () => handleRequest(new Request("https://example.invalid/readyz"), env);
    const ready = await read();
    assert.equal(ready.status, 200);
    const body = await ready.json();
    assert.equal(body.rpcChecks, 3);
    assert.equal(body.rpcEndpointsHealthy, 2);
    assert.equal(body.paymentIntakeOpen, false);
    stale = new Set(["second.example", "third.example"]);
    assert.equal((await read()).status, 503);
    env.BASE_MAINNET_RPC_SECOND_FALLBACK_URL = "https://first.example/other";
    assert.equal((await read()).status, 503);
  } finally { db.sqlite.close(); }
});

test("default transport uses shared readiness cache and fails closed on rate limits", async () => {
  const db = await createDatabase();
  const originalFetch = globalThis.fetch;
  const calls = [];
  let limited = false;
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    if (limited && url.includes("second.example")) {
      return new Response(null, { status: 429, headers: { "retry-after": "60" } });
    }
    const checks = JSON.parse(options.body);
    return Response.json(checks.map(({ id, method }) => ({
      id, jsonrpc: "2.0",
      result: method === "eth_chainId" ? "0x2105" : method === "eth_getCode" ? "0x6001"
        : method === "eth_call" ? "0x06" : { number: "0x64", hash: "0x" + "11".repeat(32),
          timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) },
    })));
  };
  try {
    const env = environment(db);
    const read = async () => handleRequest(new Request("https://example.invalid/readyz"), env);
    const first = await read();
    assert.equal(first.status, 200);
    assert.equal((await first.json()).paymentIntakeOpen, false);
    assert.equal(calls.length, 2);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM ajopeso_rpc_health_cache").get().n, 2);
    assert.equal((await read()).status, 200);
    assert.equal(calls.length, 2, "cached readiness must not repeat upstream requests");
    db.sqlite.exec("DELETE FROM ajopeso_rpc_health_cache");
    limited = true;
    const failed = await read();
    assert.equal(failed.status, 503);
    assert.equal((await failed.json()).rpcEndpointsHealthy, 1);
    assert.equal(calls.length, 4);
    assert.equal((await read()).status, 503);
    assert.equal(calls.length, 4, "rate-limited provider must remain in backoff");
  } finally {
    globalThis.fetch = originalFetch;
    db.sqlite.close();
  }
});
