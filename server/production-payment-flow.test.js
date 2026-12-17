import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { privateKeyToAccount } from "viem/accounts";
import { encodeTransfer } from "../sdk/ajolopeso-pay.js";
import { EVM_PRODUCTION_NETWORKS } from "../sdk/evm-payment-networks.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { paymentAuthorizationMessage } from "../sdk/payment-authorization.js";
import { createMerchantApi } from "./merchant-api.js";
import { merchantWebAsset } from "./merchant-web-assets.js";
import { createPostgresStore } from "./postgres-store.js";

// All keys, transactions, and RPC responses are synthetic. No network RPC or wallet is contacted.
test("Base production flow over HTTP persists one finalized payment and exports it", async () => {
  const db = new PGlite();
  let server;
  try {
    for (const file of ["merchant-postgres.sql", "merchant-multitestnet-migration.sql", "merchant-base-production-migration.sql",
      "merchant-token-metadata-migration.sql", "merchant-webhook-management-migration.sql", "merchant-session-management-migration.sql",
      "merchant-refunds-migration.sql", "merchant-api-key-rotation-migration.sql", "merchant-access-keys-migration.sql",
      "merchant-global-payment-pause-migration.sql", "merchant-api-rate-limits-migration.sql", "merchant-base-router-migration.sql"]) {
      await db.exec(await readFile(new URL(`../schema/${file}`, import.meta.url), "utf8"));
    }
    const pool = { query: (...args) => db.query(...args), connect: async () => ({ query: (...args) => db.query(...args), release() {} }) };
    const key = `ajop_${"p".repeat(43)}`;
    const ops = `ops_${"o".repeat(40)}`;
    const origin = "https://merchant.example";
    const recipient = "0x2222222222222222222222222222222222222222";
    const usdc = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address.toLowerCase();
    // Public deterministic test fixture. Never fund or use outside tests.
    const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
    const payer = account.address.toLowerCase();
    const hash = `0x${"a".repeat(64)}`;
    const blockHash = `0x${"b".repeat(64)}`;
    const amount = "2500000";
    await pool.query(`INSERT INTO ajolopeso.merchants
      (id, name, api_key_sha256, chain_id, token_address, token_symbol, token_decimals, recipient, allowed_origins)
      VALUES ($1, $2, $3, 8453, $4, 'USDC', 6, $5, $6)`,
    ["production-fixture", "Fixture", createHash("sha256").update(key).digest("hex"), usdc, recipient, [origin]]);
    await pool.query("UPDATE ajolopeso.merchants SET recipient_verified_address=$1, recipient_verified_at=now() WHERE id='production-fixture'", [recipient]);
    let finalized = false;
    let blockTimestamp;
    const topic = value => `0x${value.slice(2).padStart(64, "0")}`;
    const rpcCalls = new Set();
    const api = createMerchantApi({ store: createPostgresStore(pool), networkRegistry: EVM_PRODUCTION_NETWORKS,
      paymentMode: "production", paymentsPaused: true, operationsBearerToken: ops,
      customerTokenSecret: "test-only-customer-token-secret-at-least-32-bytes", minConfirmations: 12,
      rpcUrls: { 8453: ["https://rpc-a.example", "https://rpc-b.example"] },
      fetchImpl: async (url, init) => {
        rpcCalls.add(String(url));
        const { id, method, params } = JSON.parse(init.body);
        const result = method === "eth_chainId" ? "0x2105"
          : method === "eth_getCode" ? "0x6001"
          : method === "eth_call" ? "0x06"
          : method === "eth_getTransactionByHash" ? { hash, blockHash, from: payer, to: usdc, value: "0x0", input: encodeTransfer(recipient, BigInt(amount)) }
          : method === "eth_getTransactionReceipt" ? { transactionHash: hash, blockHash, blockNumber: "0x64", status: "0x1",
            logs: [{ address: usdc, topics: [TRANSFER_TOPIC, topic(payer), topic(recipient)], data: `0x${BigInt(amount).toString(16).padStart(64, "0")}` }] }
          : method === "eth_getBlockByNumber" && params[0] === "latest" ? { number: "0x80", hash: blockHash }
          : method === "eth_getBlockByNumber" && params[0] === "finalized" ? { number: finalized ? "0x64" : "0x63", hash: blockHash }
          : method === "eth_getBlockByNumber" && params[0] === "0x64" ? { number: "0x64", hash: blockHash, timestamp: blockTimestamp }
          : undefined;
        if (result === undefined) throw new Error("Unexpected fixture RPC method");
        return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }));
      },
    });
    server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        let response = await merchantWebAsset(req.method, url.pathname);
        if (!response) {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = Buffer.concat(chunks);
          response = await api(new Request(url, { method: req.method, headers: req.headers,
            ...(body.length ? { body } : {}) }));
        }
        res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch { res.writeHead(500); res.end(); }
    });
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (path, bearer, body, extra = {}) => fetch(base + path, { method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", ...extra }, body: JSON.stringify(body) });
    const entry = await fetch(base + "/merchant");
    assert.equal(entry.status, 200);
    assert.match(await entry.text(), /Administra tus cobros/);
    assert.equal((await post("/v1/operations/payment-intake", ops, { paused: false })).status, 200);
    const createdResponse = await post("/v1/merchant/orders", key, { amountAtomic: amount, expectedPayer: payer }, { "idempotency-key": "production-e2e-0001" });
    assert.equal(createdResponse.status, 201);
    const order = await createdResponse.json();
    const anotherResponse = await post("/v1/merchant/orders", key, { amountAtomic: amount, expectedPayer: payer }, { "idempotency-key": "production-e2e-0002" });
    assert.equal(anotherResponse.status, 201);
    const another = await anotherResponse.json();
    blockTimestamp = `0x${Math.floor(Date.now() / 1000).toString(16)}`;
    const authorization = await account.signMessage({ message: paymentAuthorizationMessage(order, hash) });
    const submit = () => post(`/v1/public/orders/${order.id}/transactions`, order.customerToken,
      { transactionHash: hash, payerAuthorization: authorization }, { origin });
    const pending = await submit();
    assert.equal(pending.status, 202);
    assert.equal((await pending.json()).finalityStatus, "awaiting_finality");
    assert.equal((await db.query("SELECT count(*)::int AS n FROM ajolopeso.payment_transaction_claims")).rows[0].n, 0);
    finalized = true;
    const confirmed = await submit();
    assert.equal(confirmed.status, 200);
    assert.equal((await confirmed.json()).state, "confirmed");
    const stored = await db.query("SELECT status, transaction_hash, payer_address FROM ajolopeso.orders WHERE id = $1", [order.id]);
    assert.deepEqual(stored.rows, [{ status: "confirmed", transaction_hash: hash, payer_address: payer }]);
    const replayAuthorization = await account.signMessage({ message: paymentAuthorizationMessage(another, hash) });
    const replay = await post(`/v1/public/orders/${another.id}/transactions`, another.customerToken,
      { transactionHash: hash, payerAuthorization: replayAuthorization }, { origin });
    assert.equal(replay.status, 409);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM ajolopeso.payment_transaction_claims")).rows[0].n, 1);
    assert.equal((await post("/v1/operations/payment-intake", ops, { paused: true })).status, 200);
    const blocked = await post("/v1/merchant/orders", key, { amountAtomic: amount }, { "idempotency-key": "production-e2e-0003" });
    assert.equal(blocked.status, 503);
    const csv = await fetch(base + "/v1/merchant/orders?format=csv", { headers: { authorization: `Bearer ${key}` } });
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), new RegExp(`${order.id}.*confirmed.*8453`));
    assert.equal(rpcCalls.size, 2);
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await db.close();
  }
});
