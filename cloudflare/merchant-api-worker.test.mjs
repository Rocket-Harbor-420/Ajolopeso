import test from "node:test";
import assert from "node:assert/strict";
import { createMerchantWorker, createRequestScopedPostgresPool } from "./merchant-api-worker.mjs";

class FakeClient {
  static calls = [];

  constructor(config) {
    this.config = config;
    this.ended = false;
    FakeClient.calls.push(this);
  }

  async connect() { this.connected = true; }
  async query(sql, values) {
    if (sql === "SELECT 1 AS ready") return { rows: [{ ready: 1 }] };
    return { rows: [{ sql, values, client: FakeClient.calls.indexOf(this) }] };
  }
  async end() { this.ended = true; }
}

const env = {
  HYPERDRIVE: { connectionString: "postgres://worker-db" },
  CUSTOMER_TOKEN_HMAC_SECRET: "x".repeat(32),
  PAYMENT_MODE: "testnet",
  ARBITRUM_SEPOLIA_RPC_URL: "https://rpc.test.invalid",
};

test("direct queries reuse one request-scoped client and close it at request end", async () => {
  FakeClient.calls = [];
  const pool = createRequestScopedPostgresPool({ ClientCtor: FakeClient, connectionString: "postgres://db" });
  const first = await pool.query("SELECT $1", [7]);
  const second = await pool.query("SELECT $1", [8]);
  assert.equal(first.rows[0].values[0], 7);
  assert.equal(second.rows[0].client, first.rows[0].client);
  assert.equal(FakeClient.calls.length, 1);
  assert.equal(FakeClient.calls[0].ended, false);
  await pool.end();
  assert.equal(FakeClient.calls[0].ended, true);
});

test("transaction client remains open until release and release is idempotent", async () => {
  FakeClient.calls = [];
  const scheduled = [];
  const pool = createRequestScopedPostgresPool({
    ClientCtor: FakeClient,
    connectionString: "postgres://db",
    waitUntil: (promise) => scheduled.push(promise),
  });
  await pool.query("SELECT primary");
  const client = await pool.connect();
  await client.query("BEGIN");
  assert.equal(FakeClient.calls[1].ended, false);
  client.release();
  client.release();
  await Promise.all(scheduled);
  assert.equal(FakeClient.calls[1].ended, true);
  assert.equal(scheduled.length, 1);
  assert.equal(FakeClient.calls[0].ended, false);
  await pool.end();
  assert.equal(FakeClient.calls[0].ended, true);
});

test("health check is available without initializing payment secrets or database", async () => {
  const worker = createMerchantWorker({
    ClientCtor: FakeClient,
    apiFactory: () => { throw new Error("must not initialize"); },
  });
  const response = await worker.fetch(new Request("https://api.example/healthz"), {}, {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, runtime: "cloudflare-workers" });
});

test("missing database binding fails closed without constructing the API", async () => {
  let called = false;
  const worker = createMerchantWorker({
    ClientCtor: FakeClient,
    apiFactory: () => { called = true; return async () => new Response("unexpected"); },
  });
  const response = await worker.fetch(new Request("https://api.example/v1/merchant/orders"), { ...env, HYPERDRIVE: undefined }, {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "production_database_unavailable" });
  assert.equal(called, false);
});

test("API handler receives payment config and forwards the original request", async () => {
  let receivedOptions;
  const expectedRequest = new Request("https://api.example/v1/public/orders", { method: "GET" });
  const worker = createMerchantWorker({
    ClientCtor: FakeClient,
    configResolver: () => ({ mode: "testnet", rpcUrls: { 421614: "https://rpc.test.invalid" }, networkRegistry: { 421614: {} }, minConfirmations: 2, paymentsPaused: false }),
    apiFactory: (options) => {
      receivedOptions = options;
      return async (request) => {
        if (request !== expectedRequest) return new Response("wrong request", { status: 500 });
        assert.equal(await options.store.checkDatabase(), true);
        return Response.json({ forwarded: true });
      };
    },
  });
  const response = await worker.fetch(expectedRequest, env, {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { forwarded: true });
  assert.equal(receivedOptions.customerTokenSecret, env.CUSTOMER_TOKEN_HMAC_SECRET);
  assert.deepEqual(receivedOptions.rpcUrls, { 421614: "https://rpc.test.invalid" });
  assert.equal(typeof receivedOptions.store.checkDatabase, "function");
  assert.equal(FakeClient.calls[0].ended, true);
});

test("production mode without operations bearer token fails closed", async () => {
  let called = false;
  const worker = createMerchantWorker({
    ClientCtor: FakeClient,
    configResolver: () => ({ mode: "production", rpcUrls: { 8453: ["https://rpc-a.invalid", "https://rpc-b.invalid"] }, networkRegistry: { 8453: {} }, minConfirmations: 2, paymentsPaused: true }),
    apiFactory: () => { called = true; return async () => new Response("unexpected"); },
  });
  const response = await worker.fetch(new Request("https://api.example/v1/merchant/orders"), { ...env, PAYMENT_MODE: "production", HYPERDRIVE_CACHE_DISABLED: "true" }, {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "runtime_configuration_unavailable" });
  assert.equal(called, false);
});


test("production requires an explicit cache-disabled attestation before opening the database", async () => {
  let called = false;
  const worker = createMerchantWorker({
    ClientCtor: FakeClient,
    configResolver: () => ({ mode: "production", rpcUrls: {}, networkRegistry: {}, minConfirmations: 2, paymentsPaused: true }),
    apiFactory: () => { called = true; return async () => new Response("ok"); },
  });
  const production = { ...env, OPERATIONS_BEARER_TOKEN: "y".repeat(32) };
  for (const value of [undefined, "false", "TRUE"]) {
    const response = await worker.fetch(new Request("https://api.example/v1/merchant/orders"), { ...production, HYPERDRIVE_CACHE_DISABLED: value }, {});
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "database_cache_configuration_unverified" });
  }
  assert.equal(called, false);
  const response = await worker.fetch(new Request("https://api.example/v1/merchant/orders"), { ...production, HYPERDRIVE_CACHE_DISABLED: "true" }, {});
  assert.equal(response.status, 200);
  assert.equal(called, true);
});
