import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { createMerchantApi } from "../server/merchant-api.js";
import { createPostgresStore } from "../server/postgres-store.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";

const connectionString = process.env.DATABASE_URL;
const databaseUrl = connectionString ? new URL(connectionString) : null;
if (process.env.AJOLPESO_TEST_DATABASE !== "1" || !databaseUrl || !["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname)) {
  throw new Error("Set AJOLPESO_TEST_DATABASE=1 and DATABASE_URL to a local, disposable test database.");
}
if (!/(?:test|ajotest)$/i.test(databaseUrl.pathname.slice(1))) {
  throw new Error("The disposable database name must end in test or ajotest.");
}

const pool = new pg.Pool({ connectionString, ssl: false, max: 4 });
const merchantId = randomUUID();
const merchantKey = `ajop_test_${randomUUID()}`;
const merchantKeyHash = createHash("sha256").update(merchantKey).digest("hex");
const token = `0x${"11".repeat(20)}`;
const recipient = `0x${"22".repeat(20)}`;
const payer = `0x${"33".repeat(20)}`;
const txHash = `0x${"44".repeat(32)}`;
const raceTxHash = `0x${"66".repeat(32)}`;
const blockHash = `0x${"55".repeat(32)}`;
const amount = "700";
let currentHead = 0x20n;
let currentChainId = "0x66eee";
let expectedTransaction;
let expectedReceipt;

function word(hex) {
  return hex.padStart(64, "0");
}

const fetchImpl = async (_url, request) => {
  const rpcRequest = JSON.parse(request.body);
  const results = {
    eth_chainId: currentChainId,
    eth_getTransactionByHash: expectedTransaction,
    eth_getTransactionReceipt: expectedReceipt,
    eth_blockNumber: `0x${currentHead.toString(16)}`,
  };
  assert.ok(Object.hasOwn(results, rpcRequest.method), `unexpected RPC method ${rpcRequest.method}`);
  return Response.json({ jsonrpc: "2.0", id: rpcRequest.id, result: results[rpcRequest.method] });
};

const api = createMerchantApi({
  store: createPostgresStore(pool),
  rpcUrl: "https://rpc.example.invalid",
  customerTokenSecret: "integration-test-secret-0123456789-abcdef",
  minConfirmations: 2,
  fetchImpl,
});

async function request(path, { method = "GET", headers = {}, body } = {}) {
  return api(new Request(`https://merchant-api.example.invalid${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));
}

try {
  await pool.query(await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8"));
  await pool.query(
    `INSERT INTO ajolopeso.merchants
      (id,name,api_key_sha256,chain_id,token_address,recipient,allowed_origins)
     VALUES ($1,'Disposable PostgreSQL E2E fixture',$2,421614,$3,$4,ARRAY['https://shop.example'])`,
    [merchantId, merchantKeyHash, token, recipient],
  );

  const created = await request("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "idempotency-key": `e2e-${randomUUID()}` },
    body: { amountAtomic: amount, expectedPayer: payer, ttlSeconds: 3600 },
  });
  assert.equal(created.status, 201);
  const order = await created.json();
  assert.equal(order.status, "pending");
  assert.equal(order.chainId, 421614);

  const calldata = `0xa9059cbb${word(recipient.slice(2))}${word(BigInt(amount).toString(16))}`;
  expectedTransaction = { hash: txHash, from: payer, to: token, value: "0x0", input: calldata };
  expectedReceipt = {
    transactionHash: txHash,
    blockNumber: "0x20",
    status: "0x1",
    logs: [{
      address: token,
      topics: [TRANSFER_TOPIC, `0x${word(payer.slice(2))}`, `0x${word(recipient.slice(2))}`],
      data: `0x${word(BigInt(amount).toString(16))}`,
    }],
  };

  const customerHeaders = { authorization: `Bearer ${order.customerToken}` };
  const negativeCases = [
    ["wrong network", () => { currentChainId = "0x1"; }],
    ["wrong token", () => { currentChainId = "0x66eee"; expectedTransaction = { ...expectedTransaction, to: recipient }; }],
    ["wrong recipient", () => { expectedTransaction = { ...expectedTransaction, to: token, input: `0xa9059cbb${word(payer.slice(2))}${word(BigInt(amount).toString(16))}` }; }],
    ["wrong amount", () => { expectedTransaction = { ...expectedTransaction, input: calldata.replace(word(BigInt(amount).toString(16)), word("2bd")) }; }],
    ["failed receipt", () => { expectedTransaction = { ...expectedTransaction, input: calldata }; expectedReceipt = { ...expectedReceipt, status: "0x0" }; }],
  ];
  for (const [label, mutate] of negativeCases) {
    mutate();
    const rejected = await request(`/v1/public/orders/${order.id}/transactions`, {
      method: "POST", headers: customerHeaders, body: { transactionHash: txHash },
    });
    assert.equal(rejected.status, 422, label);
    assert.equal((await pool.query("SELECT status FROM ajolopeso.orders WHERE id=$1", [order.id])).rows[0].status, "pending");
  }
  assert.equal((await pool.query("SELECT count(*)::int AS claims FROM ajolopeso.payment_transaction_claims WHERE transaction_hash=$1", [txHash])).rows[0].claims, 0);
  currentChainId = "0x66eee";
  expectedTransaction = { ...expectedTransaction, to: token, input: calldata };
  expectedReceipt = { ...expectedReceipt, status: "0x1" };

  const pending = await request(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST", headers: customerHeaders, body: { transactionHash: txHash },
  });
  assert.equal(pending.status, 202);
  assert.equal((await pending.json()).state, "pending");
  assert.equal((await pool.query("SELECT status FROM ajolopeso.orders WHERE id=$1", [order.id])).rows[0].status, "pending");

  currentHead = 0x21n;
  const settled = await request(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST", headers: customerHeaders, body: { transactionHash: txHash },
  });
  assert.equal(settled.status, 200);
  assert.equal((await settled.json()).state, "confirmed");

  const persisted = await pool.query(
    `SELECT o.status, o.transaction_hash, o.confirmed_block::text AS confirmed_block,
            c.order_id, count(*) OVER () AS claim_count
       FROM ajolopeso.orders o
       JOIN ajolopeso.payment_transaction_claims c ON c.order_id=o.id
      WHERE o.id=$1`,
    [order.id],
  );
  assert.equal(persisted.rows[0].status, "confirmed");
  assert.equal(persisted.rows[0].transaction_hash, txHash);
  assert.equal(persisted.rows[0].confirmed_block, "32");
  assert.equal(persisted.rows[0].claim_count, "1");

  const readBack = await request(`/v1/public/orders/${order.id}`, { headers: customerHeaders });
  assert.equal(readBack.status, 200);
  assert.equal((await readBack.json()).status, "confirmed");

  const replay = await request("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "idempotency-key": `e2e-${randomUUID()}` },
    body: { amountAtomic: amount, expectedPayer: payer, ttlSeconds: 3600 },
  });
  const duplicateOrder = await replay.json();
  const duplicate = await request(`/v1/public/orders/${duplicateOrder.id}/transactions`, {
    method: "POST", headers: { authorization: `Bearer ${duplicateOrder.customerToken}` }, body: { transactionHash: txHash },
  });
  assert.equal(duplicate.status, 422);
  assert.equal((await pool.query("SELECT count(*)::int AS claims FROM ajolopeso.payment_transaction_claims WHERE transaction_hash=$1", [txHash])).rows[0].claims, 1);
  assert.equal((await pool.query("SELECT status FROM ajolopeso.orders WHERE id=$1", [duplicateOrder.id])).rows[0].status, "pending");

  const raceOrders = await Promise.all([1, 2].map(async () => {
    const response = await request("/v1/merchant/orders", {
      method: "POST",
      headers: { authorization: `Bearer ${merchantKey}`, "idempotency-key": `race-${randomUUID()}` },
      body: { amountAtomic: amount, expectedPayer: payer, ttlSeconds: 3600 },
    });
    assert.equal(response.status, 201);
    return response.json();
  }));
  expectedTransaction = { ...expectedTransaction, hash: raceTxHash };
  expectedReceipt = { ...expectedReceipt, transactionHash: raceTxHash };
  const raceResponses = await Promise.all(raceOrders.map((raceOrder) => request(`/v1/public/orders/${raceOrder.id}/transactions`, {
    method: "POST", headers: { authorization: `Bearer ${raceOrder.customerToken}` }, body: { transactionHash: raceTxHash },
  })));
  assert.deepEqual(raceResponses.map((response) => response.status).sort(), [200, 422]);
  const raceState = await pool.query(
    `SELECT status, count(*) OVER () AS order_count
      FROM ajolopeso.orders WHERE id = ANY($1::text[])
      ORDER BY status`,
    [raceOrders.map((raceOrder) => raceOrder.id)],
  );
  assert.equal(raceState.rows.length, 2);
  assert.deepEqual(raceState.rows.map((row) => row.status), ["confirmed", "pending"]);
  assert.ok(raceState.rows.every((row) => row.order_count === "2"));
  assert.equal((await pool.query("SELECT count(*)::int AS claims FROM ajolopeso.payment_transaction_claims WHERE transaction_hash=$1", [raceTxHash])).rows[0].claims, 1);

  console.log(JSON.stringify({
    database: databaseUrl.pathname.slice(1),
    orderId: order.id,
    chainId: 421614,
    amountAtomic: amount,
    confirmationsRequired: 2,
    outcomes: ["wrong network rejected", "wrong token rejected", "wrong recipient rejected", "wrong amount rejected", "failed receipt rejected", "pending at 1 confirmation", "confirmed at 2 confirmations", "duplicate claim rejected", "concurrent claim race: one order confirmed and one rejected"],
    persistedClaimCount: 1,
    raceClaimCount: 1,
    transactionHash: txHash,
    simulatedRpc: true,
  }, null, 2));
} finally {
  await pool.query("DELETE FROM ajolopeso.payment_transaction_claims WHERE transaction_hash IN ($1,$2)", [txHash, raceTxHash]).catch(() => {});
  await pool.query("DELETE FROM ajolopeso.orders WHERE merchant_id=$1", [merchantId]).catch(() => {});
  await pool.query("DELETE FROM ajolopeso.merchants WHERE id=$1", [merchantId]).catch(() => {});
  await pool.end();
}
