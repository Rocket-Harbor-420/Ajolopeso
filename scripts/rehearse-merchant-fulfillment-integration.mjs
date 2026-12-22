import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createMerchantApi } from "../server/merchant-api.js";
import { createOrGetReferenceEntitlement } from "../server/reference-store-fulfillment.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";

const schema = await readFile(new URL("../schema/reference-store.sql", import.meta.url), "utf8");
const apiKey = `ajop_${"x".repeat(43)}`;
const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
const customerTokenSecret = "test-only-secret-32-bytes-minimum!";
const merchantId = "00000000-0000-4000-8000-000000000002";
const tokenAddress = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const payer = "0x3333333333333333333333333333333333333333";
const amountAtomic = 2_500_000n;
const txHash = `0x${"ab".repeat(32)}`;
const now = Date.now();
const orders = new Map();
const idempotency = new Map();
const grants = new Map();
const claimedHashes = new Map();
const merchant = {
  id: merchantId,
  chainId: 421614,
  tokenAddress,
  recipient,
  allowedOrigins: ["https://shop.example"],
  disabledAt: null,
};

const rateLimits = new Map();
const store = {
  async consumeMerchantRateLimit({ merchantId: id, scope, limit, windowSeconds, now: timestamp }) {
    const window = Math.floor(timestamp / (windowSeconds * 1000));
    const key = [id, scope, window].join(":");
    const hits = (rateLimits.get(key) || 0) + 1;
    rateLimits.set(key, hits);
    return { allowed: hits <= limit, retryAfterSeconds: windowSeconds };
  },
  async findMerchantByApiKeyHash(hash) {
    return hash === apiKeyHash ? merchant : null;
  },
  async createOrGetOrder(input) {
    const key = `${merchantId}:${input.idempotencyKey}`;
    const existing = idempotency.get(key);
    if (existing) return { order: existing, replayed: true };
    const order = { ...input, status: "pending", transactionHash: null, confirmedBlock: null };
    orders.set(order.id, order);
    idempotency.set(key, order);
    return { order, replayed: false };
  },
  async getPublicOrder(id, tokenHash) {
    const order = orders.get(id);
    return order?.customerTokenHash === tokenHash
      ? { ...order, allowedOrigins: merchant.allowedOrigins }
      : null;
  },
  async getOrder(id) {
    const order = orders.get(id);
    return order ? { ...order, payer: order.expectedPayer } : null;
  },
  async getOrderForCors(id) {
    return orders.has(id) ? { id, allowedOrigins: merchant.allowedOrigins } : null;
  },
  async expireOrder(id) {
    const order = orders.get(id);
    if (order) order.status = "expired";
  },
  async recordPendingTransaction({ orderId, transactionHash }) {
    const order = orders.get(orderId);
    if (!order || order.status !== "pending") return false;
    if (order.submittedTransactionHash && order.submittedTransactionHash !== transactionHash) return false;
    order.submittedTransactionHash = transactionHash;
    return true;
  },
  async claimTransactionAndConfirm({ orderId, transactionHash, blockNumber }) {
    const order = orders.get(orderId);
    if (!order || order.status !== "pending") return false;
    if (order.submittedTransactionHash && order.submittedTransactionHash !== transactionHash) return false;
    const claimedBy = claimedHashes.get(transactionHash.toLowerCase());
    if (claimedBy && claimedBy !== orderId) return false;
    claimedHashes.set(transactionHash.toLowerCase(), orderId);
    order.status = "confirmed";
    order.transactionHash = transactionHash;
    order.submittedTransactionHash = transactionHash;
    order.confirmedBlock = blockNumber;
    return true;
  },
  async createOrGetFulfillmentGrant({ id, merchantId: requestedMerchantId, orderId }) {
    const order = orders.get(orderId);
    if (!order || order.merchantId !== requestedMerchantId) {
      return { grant: null, replayed: false, reason: "order_not_found" };
    }
    if (order.status !== "confirmed" || !order.transactionHash) {
      return { grant: null, replayed: false, reason: "order_not_confirmed" };
    }
    const existing = grants.get(orderId);
    if (existing) {
      if (existing.transactionHash !== order.transactionHash) {
        return { grant: null, replayed: false, reason: "fulfillment_grant_conflict" };
      }
      return { grant: existing, replayed: true };
    }
    const grant = {
      id,
      merchantId: requestedMerchantId,
      orderId,
      transactionHash: order.transactionHash,
      createdAt: new Date(now).toISOString(),
    };
    grants.set(orderId, grant);
    return { grant, replayed: false };
  },
};

const rpcState = { head: "0x10" };
const addressTopic = (value) => `0x${value.slice(2).padStart(64, "0")}`;
const transferInput = `0xa9059cbb${recipient.slice(2).padStart(64, "0")}${amountAtomic.toString(16).padStart(64, "0")}`;
const fetchImpl = async (_url, init) => {
  const { id, method } = JSON.parse(init.body);
  const result = {
    eth_chainId: "0x66eee",
    eth_getTransactionByHash: {
      hash: txHash,
      to: tokenAddress,
      from: payer,
      value: "0x0",
      input: transferInput,
    },
    eth_getTransactionReceipt: {
      transactionHash: txHash,
      status: "0x1",
      blockNumber: "0x10",
      logs: [{
        address: tokenAddress,
        topics: [TRANSFER_TOPIC, addressTopic(payer), addressTopic(recipient)],
        data: `0x${amountAtomic.toString(16).padStart(64, "0")}`,
      }],
    },
    eth_blockNumber: rpcState.head,
  }[method];
  assert.notEqual(result, undefined, `unexpected RPC method ${method}`);
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

const api = createMerchantApi({
  store,
  rpcUrl: "https://rpc.example",
  customerTokenSecret,
  minConfirmations: 2,
  fetchImpl,
  now: () => now,
});
const db = await PGlite.create();
try {
  await db.exec(schema);
  const createOrder = () => api(new Request("https://api.example/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-acceptance-2026-0001",
    },
    body: JSON.stringify({ amountAtomic: amountAtomic.toString(), expectedPayer: payer }),
  }));
  const created = await createOrder();
  assert.equal(created.status, 201);
  const order = await created.json();
  assert.equal(order.chainId, 421614);
  assert.equal(order.tokenAddress, tokenAddress);
  assert.equal(order.recipient, recipient);
  assert.equal(order.amountAtomic, amountAtomic.toString());
  assert.equal(order.replayed, false);
  assert.equal((await createOrder()).status, 200, "merchant order creation retry must be idempotent");

  const payment = () => api(new Request(`https://api.example/v1/public/orders/${order.id}/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: JSON.stringify({ transactionHash: txHash }),
  }));
  const getGrant = (method = "POST") => api(new Request(`https://api.example/v1/merchant/orders/${order.id}/fulfillment-grant`, {
    method,
    headers: { authorization: `Bearer ${apiKey}` },
  }));

  const wrongMethod = await getGrant("GET");
  assert.equal(wrongMethod.status, 405, "fulfillment grants are created with POST only");
  const earlyGrant = await getGrant();
  assert.equal(earlyGrant.status, 409, "an unpaid order must not receive a fulfillment grant");
  const pending = await payment();
  assert.equal(pending.status, 202);
  assert.equal((await pending.json()).confirmations, 1);
  assert.equal((await store.getOrder(order.id)).status, "pending");

  rpcState.head = "0x11";
  const confirmed = await payment();
  assert.equal(confirmed.status, 200);
  const paymentResult = await confirmed.json();
  assert.equal(paymentResult.state, "confirmed");
  assert.equal(paymentResult.transactionHash, txHash);
  assert.equal(paymentResult.confirmations, 2);
  assert.equal((await store.getOrder(order.id)).status, "confirmed");

  const [firstGrantResponse, replayGrantResponse] = await Promise.all([getGrant(), getGrant()]);
  assert.equal(firstGrantResponse.status, 201);
  assert.equal(replayGrantResponse.status, 200);
  const firstGrant = await firstGrantResponse.json();
  const replayGrant = await replayGrantResponse.json();
  assert.equal(replayGrant.id, firstGrant.id);
  assert.equal(replayGrant.replayed, true);

  const [firstDelivery, concurrentRetry] = await Promise.all([
    createOrGetReferenceEntitlement(db, { grant: firstGrant, sku: "evm-kit-v1" }),
    createOrGetReferenceEntitlement(db, { grant: replayGrant, sku: "evm-kit-v1" }),
  ]);
  assert.equal(firstDelivery.entitlement.id, concurrentRetry.entitlement.id);
  assert.equal([firstDelivery, concurrentRetry].filter((entry) => !entry.replayed).length, 1);
  assert.equal([firstDelivery, concurrentRetry].filter((entry) => entry.replayed).length, 1);

  const afterRestart = await PGlite.create({ loadDataDir: await db.dumpDataDir() });
  try {
    const recovered = await createOrGetReferenceEntitlement(afterRestart, {
      grant: replayGrant,
      sku: "evm-kit-v1",
    });
    assert.equal(recovered.replayed, true);
    assert.equal(recovered.entitlement.id, firstDelivery.entitlement.id);
    await assert.rejects(
      createOrGetReferenceEntitlement(afterRestart, { grant: replayGrant, sku: "different-kit" }),
      { code: "fulfillment_entitlement_conflict" },
    );
    const rows = await afterRestart.query("SELECT count(*)::int AS count FROM reference_store.digital_entitlements");
    assert.equal(rows.rows[0].count, 1);
  } finally {
    await afterRestart.close();
  }

  console.log("PASS: create order -> pending payment -> confirmed payment -> merchant grant -> one idempotent delivery, including concurrent retry and restore replay.");
  console.log(`chainId=421614 order=${order.id} amountAtomic=${order.amountAtomic} tx=${txHash} confirmations=2 deliveryCount=1 simulatedRpc=true`);
} finally {
  await db.close();
}
