import test from "node:test";
import assert from "node:assert/strict";
import { createMerchantWorker, createRequestScopedPostgresPool, resolveWorkerRouterConfig } from "./merchant-api-worker.mjs";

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

test("router configuration is opt-in and rejects partial or non-production values", () => {
  const address = "0x" + "12".repeat(20);
  const runtimeSha256 = "ab".repeat(32);
  assert.equal(resolveWorkerRouterConfig({}, "production"), null);
  assert.deepEqual(resolveWorkerRouterConfig({ BASE_USDC_ROUTER_ADDRESS: address,
    BASE_USDC_ROUTER_RUNTIME_SHA256: runtimeSha256 }, "production"), { address, runtimeSha256 });
  for (const [config, mode] of [
    [{ BASE_USDC_ROUTER_ADDRESS: address }, "production"],
    [{ BASE_USDC_ROUTER_RUNTIME_SHA256: runtimeSha256 }, "production"],
    [{ BASE_USDC_ROUTER_ADDRESS: "0x" + "00".repeat(20), BASE_USDC_ROUTER_RUNTIME_SHA256: runtimeSha256 }, "production"],
    [{ BASE_USDC_ROUTER_ADDRESS: address, BASE_USDC_ROUTER_RUNTIME_SHA256: runtimeSha256 }, "testnet"],
    [{ BASE_USDC_ROUTER_ADDRESS: "", BASE_USDC_ROUTER_RUNTIME_SHA256: "" }, "production"]
  ]) assert.throws(() => resolveWorkerRouterConfig(config, mode));
});

test("worker passes the configured production router to the merchant API", async () => {
  const address = "0x" + "12".repeat(20), runtimeSha256 = "ab".repeat(32);
  let observed;
  const worker = createMerchantWorker({ ClientCtor: FakeClient,
    configResolver: () => ({ mode: "production", rpcUrls: {}, networkRegistry: {}, minConfirmations: 2, paymentsPaused: true }),
    apiFactory: config => { observed = config.routerConfig; return async () => new Response("ok"); } });
  const response = await worker.fetch(new Request("https://api.example/v1/merchant/orders"), {
    ...env, HYPERDRIVE_CACHE_DISABLED: "true", OPERATIONS_BEARER_TOKEN: "x".repeat(32),
    BASE_USDC_ROUTER_ADDRESS: address, BASE_USDC_ROUTER_RUNTIME_SHA256: runtimeSha256
  }, {});
  assert.equal(response.status, 200);
  assert.deepEqual(observed, { address, runtimeSha256 });
});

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

test("production requires explicit verification that Hyperdrive caching is disabled", async () => {
  let called = false;
  const worker = createMerchantWorker({
    ClientCtor: FakeClient,
    configResolver: () => ({ mode: "production", paymentsPaused: true }),
    apiFactory: () => { called = true; return async () => new Response("unexpected"); },
  });
  const response = await worker.fetch(new Request("https://api.example/v1/merchant/orders"), env, {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "database_cache_configuration_unverified" });
  assert.equal(called, false);
});
