import assert from "node:assert/strict";
import test from "node:test";
import { runAjolopesoCli } from "./ajopeso.mjs";
import { encodeFunctionData, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { recipientProofMessage } from "../../../server/merchant-recipient-proof.js";

const API_KEY = "k".repeat(48);
const ORDER_ID = "123e4567-e89b-42d3-a456-426614174000";
const CUSTOMER_TOKEN = "customer_token_12345678901234567890";
const ENDPOINT_ID = "223e4567-e89b-42d3-a456-426614174000";
const env = {
  AJOLPESO_API_ORIGIN: "https://api.example.test",
  AJOLPESO_CHECKOUT_ORIGIN: "https://checkout.example.test",
  AJOLPESO_MERCHANT_API_KEY: API_KEY,
};

test("production router CLI returns an unsigned registration for the pinned order", async () => {
  const router = "0x" + "22".repeat(20), treasury = "0x" + "33".repeat(20), payer = "0x" + "11".repeat(20);
  const orderHash = "0x" + "44".repeat(32), expiresAt = "2026-12-13T12:00:00.000Z";
  const data = encodeFunctionData({ abi: parseAbi(["function createInvoice(bytes32,address,uint128,uint64)"]),
    functionName: "createInvoice", args: [orderHash, payer, 2500000n, BigInt(Date.parse(expiresAt) / 1000)] });
  let output, request;
  await runAjolopesoCli(["order", "create", "--environment", "production", "--amount-atomic", "2500000",
    "--idempotency-key", "router-order-123456", "--payment-method", "base-invoice-router", "--expected-payer", payer,
    "--router-address", router, "--router-treasury", treasury], { env, write: value => { output = value; },
    fetchImpl: async (_, init) => { request = JSON.parse(init.body); return Response.json({
      id: ORDER_ID, customerToken: CUSTOMER_TOKEN, amountAtomic: "2500000", chainId: 8453, environment: "production",
      tokenAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", tokenSymbol: "USDC", tokenDecimals: 6,
      status: "pending", expiresAt, paymentMethod: "base-invoice-router", routerAddress: router,
      recipient: treasury, expectedPayer: payer, orderHash, routerInstructions: { create: { to: router, data } }
    }); } });
  assert.equal(request.paymentMethod, "base-invoice-router");
  assert.deepEqual(JSON.parse(output).managerRegistration, { to: router, data, value: "0x0", chainId: 8453 });
});

test("order create uses an idempotency key, hides API key from output, and identifies scoped link as sensitive", async () => {
  let request;
  let output;
  const fetchImpl = async (url, init) => {
    request = { url: String(url), init };
    return Response.json({
      id: ORDER_ID,
      customerToken: CUSTOMER_TOKEN,
      amountAtomic: "2500000",
      chainId: 8453,
      environment: "production",
      tokenAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      tokenSymbol: "USDC",
      tokenDecimals: 6,
      status: "pending",
      expiresAt: "2026-12-13T01:00:00.000Z",
      replayed: false,
    });
  };
  await runAjolopesoCli(["order", "create", "--environment", "production", "--amount-atomic", "2500000", "--idempotency-key", "store-order-84920123"], {
    env, fetchImpl, write: (value) => { output = value; },
  });

  assert.equal(request.url, "https://api.example.test/v1/merchant/orders");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.authorization, `Bearer ${API_KEY}`);
  assert.equal(request.init.headers["idempotency-key"], "store-order-84920123");
  assert.equal(JSON.parse(request.init.body).amountAtomic, "2500000");
  assert.ok(request.init.signal instanceof AbortSignal);
  assert.ok(!output.includes(API_KEY));
  assert.ok(output.includes(`https://checkout.example.test/#orderId=${ORDER_ID}&token=${CUSTOMER_TOKEN}`));
  assert.match(output, /order-scoped bearer token/);
});

test("testnet order creation requires an explicit testnet response and marks checkout as valueless", async () => {
  let request;
  let output;
  const fetchImpl = async (url, init) => {
    request = { url: String(url), init };
    return Response.json({
      id: ORDER_ID,
      status: "pending",
      chainId: 84532,
      environment: "testnet",
      tokenAddress: "0x1111111111111111111111111111111111111111",
      tokenSymbol: "TST",
      tokenDecimals: 6,
      amountAtomic: "2500000",
      expiresAt: "2026-12-13T01:00:00.000Z",
      customerToken: CUSTOMER_TOKEN,
      replayed: false,
    });
  };
  await runAjolopesoCli(["order", "create", "--environment", "testnet", "--amount-atomic", "2500000", "--idempotency-key", "sandbox-order-84920123"], {
    env, fetchImpl, write: (value) => { output = value; },
  });
  assert.equal(request.url, "https://api.example.test/v1/merchant/orders");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers["idempotency-key"], "sandbox-order-84920123");
  assert.equal(JSON.parse(output).network, "Base Sepolia");
  assert.equal(JSON.parse(output).environment, "testnet");
  assert.match(JSON.parse(output).warning, /no monetary value/);
  assert.ok(output.includes(`https://checkout.example.test/#orderId=${ORDER_ID}&token=${CUSTOMER_TOKEN}`));

  const wrongEnvironment = async () => Response.json({
    id: ORDER_ID, status: "pending", chainId: 8453, environment: "production", tokenAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    tokenSymbol: "USDC", tokenDecimals: 6, amountAtomic: "2500000", customerToken: CUSTOMER_TOKEN,
  });
  await assert.rejects(runAjolopesoCli(["order", "create", "--environment", "testnet", "--amount-atomic", "2500000", "--idempotency-key", "sandbox-order-84920123"], { env, fetchImpl: wrongEnvironment, write() {} }), /does not match the explicit sandbox/);
});

test("order list exposes a bounded sanitized page and preserves filters", async () => {
  let request;
  let output;
  const fetchImpl = async (url, init) => {
    request = { url: String(url), init };
    return Response.json({
      total: 1, limit: 25, offset: 0, nextOffset: null,
      orders: [{ id: ORDER_ID, status: "confirmed", amountAtomic: "2500000", tokenSymbol: "USDC", chainId: 8453, createdAt: "2026-12-12T20:00:00.000Z", expiresAt: null, transactionHash: `0x${"a".repeat(64)}`, customerToken: CUSTOMER_TOKEN, payerAddress: "0x1111111111111111111111111111111111111111" }],
    });
  };
  await runAjolopesoCli(["order", "list", "--status", "confirmed", "--limit", "25"], {
    env, fetchImpl, write: (value) => { output = value; },
  });
  assert.match(request.url, /limit=25/);
  assert.match(request.url, /status=confirmed/);
  assert.equal(request.init.headers.authorization, `Bearer ${API_KEY}`);
  assert.ok(!output.includes(CUSTOMER_TOKEN));
  assert.ok(!output.includes("payerAddress"));
  assert.ok(output.includes(ORDER_ID));
});

test("webhook delivery list requires a UUID and returns only API-sanitized deliveries", async () => {
  let request;
  let output;
  const fetchImpl = async (url) => {
    request = String(url);
    return Response.json({ endpointId: ENDPOINT_ID, endpointActive: true, total: 1, deliveries: [{ id: ORDER_ID, eventType: "order.confirmed", orderId: ORDER_ID, status: "dead", attempts: 5, manualRetries: 0, lastHttpStatus: 503, lastErrorCode: "http_503", payload: { customer: "omit" } }] });
  };
  await runAjolopesoCli(["webhook", "deliveries", "--endpoint-id", ENDPOINT_ID, "--status", "dead"], {
    env, fetchImpl, write: (value) => { output = value; },
  });
  assert.match(request, /status=dead/);
  assert.ok(output.includes("http_503"));
  assert.ok(!output.includes("payload"));
  await assert.rejects(runAjolopesoCli(["webhook", "deliveries", "--endpoint-id", "bad"], { env, fetchImpl, write() {} }), /UUID/);
});

test("rejects insecure origins, invalid pagination, unsupported states, and redirects", async () => {
  await assert.rejects(runAjolopesoCli(["order", "list"], { env: { ...env, AJOLPESO_API_ORIGIN: "http://api.example.test" }, write() {} }), /HTTPS/);
  await assert.rejects(runAjolopesoCli(["order", "list", "--limit", "999"], { env, write() {} }), /between 1 and 500/);
  await assert.rejects(runAjolopesoCli(["order", "list", "--status", "paid"], { env, write() {} }), /status must be/);
  const fetchImpl = async () => new Response("", { status: 302 });
  await assert.rejects(runAjolopesoCli(["webhook", "list"], { env, fetchImpl, write() {} }), /HTTP 302/);
});

test("merchant provision requires explicit environment and stores only a hash of its one-time key", async () => {
  let query;
  let ended = false;
  let output;
  const poolFactory = (options) => {
    assert.equal(options.connectionString, "postgres://merchant-db");
    return {
      async query(sql, values) { query = { sql, values }; return { rowCount: 1 }; },
      async end() { ended = true; },
    };
  };
  await runAjolopesoCli([
    "merchant", "provision", "--environment", "testnet", "--name", "Example Store",
    "--chain-id", "421614", "--token-address", "0x1111111111111111111111111111111111111111",
    "--token-symbol", "TST", "--token-decimals", "6",
    "--recipient", "0x2222222222222222222222222222222222222222",
    "--origins", "https://shop.example,https://checkout.example",
  ], {
    env: { DATABASE_URL: "postgres://merchant-db", PG_SSL: "disable" },
    poolFactory,
    write: (value) => { output = value; },
  });
  const decoded = JSON.parse(output);
  assert.equal(decoded.environment, "testnet");
  assert.equal(decoded.network, "Arbitrum Sepolia");
  assert.match(decoded.apiKey, /^ajop_[A-Za-z0-9_-]{40,64}$/);
  assert.equal(ended, true);
  assert.match(query.sql, /api_key_sha256/);
  assert.equal(query.values[2], (await import("node:crypto")).createHash("sha256").update(decoded.apiKey).digest("hex"));
  assert.notEqual(query.values[2], decoded.apiKey);
  assert.equal(query.values[5], "TST");
  assert.equal(query.values[6], 6);
  assert.deepEqual(query.values[8], ["https://shop.example", "https://checkout.example"]);
});

test("production merchant provisioning is closed until both explicit runtime flags are enabled", async () => {
  let writes = 0;
  const poolFactory = () => ({
    async query() { writes += 1; },
    async end() {},
  });
  const account = privateKeyToAccount(`0x${"42".repeat(32)}`);
  const config = { name: "Example Store", chainId: 8453, tokenAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    recipient: account.address, origins: ["https://shop.example"] };
  const issuedAt = Date.now();
  const signature = await account.signMessage({ message: recipientProofMessage({ ...config, issuedAt }) });
  const args = [
    "merchant", "provision", "--environment", "production", "--name", "Example Store",
    "--chain-id", "8453", "--token-address", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    "--recipient", account.address, "--origins", "https://shop.example",
  ];
  await assert.rejects(
    runAjolopesoCli(args, { env: { DATABASE_URL: "postgres://merchant-db" }, poolFactory, write() {} }),
    /requires PAYMENT_MODE=production/,
  );
  assert.equal(writes, 0);
  await assert.rejects(runAjolopesoCli(args, {
    env: { DATABASE_URL: "postgres://merchant-db", PAYMENT_MODE: "production", PRODUCTION_PAYMENTS_ENABLED: "true" },
    poolFactory, write() {},
  }), /ownership signature/);
  assert.equal(writes, 0);
  await runAjolopesoCli([...args, "--recipient-proof-file", "proof.json"], {
    env: { DATABASE_URL: "postgres://merchant-db", PAYMENT_MODE: "production", PRODUCTION_PAYMENTS_ENABLED: "true" },
    poolFactory, readProofFile: async () => JSON.stringify({ issuedAt, signature }), write() {},
  });
  assert.equal(writes, 1);
});
