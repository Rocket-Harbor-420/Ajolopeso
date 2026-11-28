import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createMerchantApi } from "./merchant-api.js";
import { createPostgresStore } from "./postgres-store.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { encodePaymentIntentForTransport, createPaymentIntentTypedData } from "../sdk/payment-intent.js";
import { privateKeyToAccount } from "viem/accounts";

const merchantKey = `ajop_${"x".repeat(43)}`;
const customerTokenSecret = "test-only-secret-that-is-at-least-32-bytes";
const tokenAddress = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const shopOrigin = "https://shop.example";

function createMemoryStore() {
  const orders = new Map();
  const idempotency = new Map();
  const offlineClaims = new Map();
  const fulfillmentGrants = new Map();
  const claimedTransactionHashes = new Map();
  let confirmationClaims = 0;
  const merchant = {
    id: "merchant-test",
    name: "Test shop",
    chainId: 421614,
    tokenAddress,
    recipient,
    allowedOrigins: [shopOrigin],
    disabledAt: null,
  };
  return {
    merchant,
    async findMerchantByApiKeyHash(hash) {
      const expected = createHash("sha256").update(merchantKey).digest("hex");
      return hash === expected ? merchant : null;
    },
    async createOrGetOrder(input) {
      const key = `${input.merchantId}:${input.idempotencyKey}`;
      if (idempotency.has(key)) return { order: idempotency.get(key), replayed: true };
      const order = { ...input, status: "pending", transactionHash: null, confirmedBlock: null };
      idempotency.set(key, order);
      orders.set(order.id, order);
      return { order, replayed: false };
    },
    async getPublicOrder(id, tokenHash) {
      const order = orders.get(id);
      return order?.customerTokenHash === tokenHash ? { ...order, allowedOrigins: merchant.allowedOrigins } : null;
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
      confirmationClaims += 1;
      const order = orders.get(orderId);
      if (!order || order.status !== "pending") return false;
      if (order.submittedTransactionHash && order.submittedTransactionHash !== transactionHash) return false;
      const existingClaim = claimedTransactionHashes.get(transactionHash.toLowerCase());
      if (existingClaim && existingClaim !== orderId) return false;
      claimedTransactionHashes.set(transactionHash.toLowerCase(), orderId);
      order.status = "confirmed";
      order.transactionHash = transactionHash;
      order.submittedTransactionHash = transactionHash;
      order.confirmedBlock = blockNumber;
      return true;
    },
    async createOrGetFulfillmentGrant({ id, merchantId, orderId }) {
      const order = orders.get(orderId);
      if (!order || order.merchantId !== merchantId) return { grant: null, replayed: false, reason: "order_not_found" };
      if (order.status !== "confirmed" || !order.transactionHash) return { grant: null, replayed: false, reason: "order_not_confirmed" };
      const existing = fulfillmentGrants.get(orderId);
      if (existing) {
        if (existing.transactionHash !== order.transactionHash) return { grant: null, replayed: false, reason: "fulfillment_grant_conflict" };
        return { grant: existing, replayed: true };
      }
      const grant = { id, merchantId, orderId, transactionHash: order.transactionHash, createdAt: new Date().toISOString() };
      fulfillmentGrants.set(orderId, grant);
      return { grant, replayed: false };
    },
    getFulfillmentGrantCount() { return fulfillmentGrants.size; },
    getConfirmationClaimCount() {
      return confirmationClaims;
    },
    async claimOfflineIntentNonce(claim) {
      const key = `${claim.token}:${claim.payer}:${claim.orderNonce}`;
      const existing = offlineClaims.get(key);
      if (existing) return existing.orderId === claim.orderId && existing.intentDigest === claim.intentDigest;
      offlineClaims.set(key, { orderId: claim.orderId, intentDigest: claim.intentDigest });
      return true;
    },
  };
}

function apiRequest(path, { method = "GET", headers = {}, body } = {}) {
  return new Request(`https://api.example${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("merchant JSON body limit is enforced while streaming without Content-Length", async () => {
  const api = createMerchantApi({ store: createMemoryStore(), rpcUrl: "https://rpc.example", customerTokenSecret });
  let chunksPulled = 0;
  let streamCancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      chunksPulled += 1;
      controller.enqueue(new Uint8Array(4096).fill(0x61));
    },
    cancel() {
      streamCancelled = true;
    },
  });
  const request = new Request("https://api.example/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-2026-large-body",
    },
    body,
    duplex: "half",
  });

  assert.equal(request.headers.has("content-length"), false);
  const response = await api(request);
  assert.equal(response.status, 413);
  const bodyValue = await response.json();
  assert.equal(bodyValue.error, "request_body_too_large");
  assert.match(bodyValue.requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(streamCancelled, true);
  assert.ok(chunksPulled < 100, `expected bounded reads; got ${chunksPulled} chunks`);
});

test("health endpoint is available without database-derived public data", async () => {
  const api = createMerchantApi({ store: createMemoryStore(), rpcUrl: "https://rpc.example", customerTokenSecret });
  const response = await api(apiRequest("/healthz"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test("merchant order creation is idempotent and returns a scoped customer token", async () => {
  const api = createMerchantApi({ store: createMemoryStore(), rpcUrl: "https://rpc.example", customerTokenSecret });
  const headers = {
    authorization: `Bearer ${merchantKey}`,
    "content-type": "application/json",
    "idempotency-key": "invoice-2026-00000001",
  };
  const body = { amountAtomic: "2500000", ttlSeconds: 900 };
  const first = await api(apiRequest("/v1/merchant/orders", { method: "POST", headers, body }));
  const firstValue = await first.json();
  assert.equal(first.status, 201);
  assert.equal(firstValue.chainId, 421614);
  assert.equal(firstValue.tokenAddress, tokenAddress);
  assert.equal(firstValue.recipient, recipient);
  assert.equal(firstValue.amountAtomic, "2500000");
  assert.equal(firstValue.replayed, false);
  assert.match(firstValue.customerToken, /^[A-Za-z0-9_-]{43}$/);

  const replay = await api(apiRequest("/v1/merchant/orders", { method: "POST", headers, body }));
  const replayValue = await replay.json();
  assert.equal(replay.status, 200);
  assert.equal(replayValue.id, firstValue.id);
  assert.equal(replayValue.customerToken, firstValue.customerToken);
  assert.equal(replayValue.replayed, true);

  const fetched = await api(apiRequest(`/v1/public/orders/${firstValue.id}`, {
    headers: {
      authorization: `Bearer ${firstValue.customerToken}`,
      origin: shopOrigin,
    },
  }));
  assert.equal(fetched.status, 200);
  assert.equal(fetched.headers.get("access-control-allow-origin"), shopOrigin);
  assert.equal((await fetched.json()).id, firstValue.id);
});

test("order creation rejects malformed amount, missing idempotency, and foreign origins", async () => {
  const api = createMerchantApi({ store: createMemoryStore(), rpcUrl: "https://rpc.example", customerTokenSecret });
  const headers = { authorization: `Bearer ${merchantKey}`, "content-type": "application/json" };
  const noKey = await api(apiRequest("/v1/merchant/orders", { method: "POST", headers, body: { amountAtomic: "1" } }));
  assert.equal(noKey.status, 400);

  const badAmount = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { ...headers, "idempotency-key": "invoice-2026-00000002" },
    body: { amountAtomic: "1.5" },
  }));
  assert.equal(badAmount.status, 400);

  const created = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { ...headers, "idempotency-key": "invoice-2026-00000003" },
    body: { amountAtomic: "1" },
  }));
  const order = await created.json();
  const foreign = await api(apiRequest(`/v1/public/orders/${order.id}`, {
    headers: { authorization: `Bearer ${order.customerToken}`, origin: "https://evil.example" },
  }));
  assert.equal(foreign.status, 403);
});

test("PostgreSQL order mapping exposes the expected payer to both verifiers", async () => {
  const row = {
    id: "d0b4a674-dbc1-4c31-a017-1e68c682e42d",
    merchant_id: "merchant-test",
    status: "pending",
    chain_id: 421614,
    token_address: tokenAddress,
    recipient,
    amount_atomic: "2500000",
    order_nonce: "123456",
    order_hash: `0x${"a".repeat(64)}`,
    expected_payer: "0x3333333333333333333333333333333333333333",
    expires_at: new Date(Date.now() + 60000),
    transaction_hash: null,
    submitted_transaction_hash: null,
    confirmed_block: null,
    request_digest: "b".repeat(64),
    customer_token_sha256: "c".repeat(64),
  };
  const store = createPostgresStore({
    query: async () => ({ rows: [row] }),
    connect: async () => { throw new Error("not used"); },
  });
  const order = await store.getOrder(row.id);
  assert.equal(order.payer, row.expected_payer);
  assert.equal(order.expectedPayer, row.expected_payer);
  assert.equal(order.amountAtomic, "2500000");
});

test("submitted payment stays pending until confirmations, then settles once", async () => {
  const store = createMemoryStore();
  let head = "0x10";
  const txHash = `0x${"d".repeat(64)}`;
  const payer = "0x3333333333333333333333333333333333333333";
  const amount = 2500000n;
  const transferInput = `0xa9059cbb${recipient.slice(2).padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`;
  const addressTopic = (value) => `0x${value.slice(2).padStart(64, "0")}`;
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
          data: `0x${amount.toString(16).padStart(64, "0")}`,
        }],
      },
      eth_blockNumber: head,
    }[method];
    assert.notEqual(result, undefined, `unexpected RPC method ${method}`);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret, fetchImpl, minConfirmations: 2 });
  const orderResponse = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-2026-00000004",
    },
    body: { amountAtomic: amount.toString(), expectedPayer: payer },
  }));
  const order = await orderResponse.json();
  assert.equal(orderResponse.status, 201);

  const paymentRequest = () => api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: txHash },
  }));
  const grantRequest = () => api(apiRequest(`/v1/merchant/orders/${order.id}/fulfillment-grant`, {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const unauthorizedGrant = await api(apiRequest(`/v1/merchant/orders/${order.id}/fulfillment-grant`, {
    headers: { authorization: `Bearer ${"z".repeat(43)}` },
  }));
  assert.equal(unauthorizedGrant.status, 401);
  const tooEarlyGrant = await grantRequest();
  assert.equal(tooEarlyGrant.status, 409);
  assert.equal((await tooEarlyGrant.json()).error, "order_not_confirmed");

  const pending = await paymentRequest();
  assert.equal(pending.status, 202);
  assert.equal((await pending.json()).state, "pending");

  head = "0x11";
  const confirmed = await paymentRequest();
  const confirmedBody = await confirmed.json();
  assert.equal(confirmed.status, 200);
  assert.equal(confirmedBody.state, "confirmed");
  assert.equal(confirmedBody.transactionHash, txHash);
  assert.equal(confirmedBody.confirmations, 2);

  const replay = await paymentRequest();
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).error, "order_confirmed");
  assert.equal(store.getConfirmationClaimCount(), 1);
  assert.equal((await store.getOrder(order.id)).transactionHash, txHash);

  const [firstGrant, concurrentReplay] = await Promise.all([grantRequest(), grantRequest()]);
  const firstGrantBody = await firstGrant.json();
  const concurrentReplayBody = await concurrentReplay.json();
  assert.equal(firstGrant.status, 201);
  assert.equal(firstGrantBody.merchantId, "merchant-test");
  assert.equal(firstGrantBody.orderId, order.id);
  assert.equal(firstGrantBody.transactionHash, txHash);
  assert.equal(firstGrantBody.status, "confirmed");
  assert.equal(firstGrantBody.replayed, false);
  assert.equal(concurrentReplay.status, 200);
  assert.equal(concurrentReplayBody.id, firstGrantBody.id);
  assert.equal(concurrentReplayBody.transactionHash, firstGrantBody.transactionHash);
  assert.equal(concurrentReplayBody.replayed, true);
  assert.equal(store.getFulfillmentGrantCount(), 1);

  // Model the merchant's downstream idempotency contract: use the durable
  // grant ID as the delivery key, so grant replays cannot create two deliveries.
  const deliveries = new Map();
  const deliver = async (grant) => {
    const existingDelivery = deliveries.get(grant.id);
    if (existingDelivery) return { ...existingDelivery, replayed: true };
    const delivery = { id: `delivery-${deliveries.size + 1}`, grantId: grant.id };
    deliveries.set(grant.id, delivery);
    return { ...delivery, replayed: false };
  };
  const [firstDelivery, replayedDelivery] = await Promise.all([
    deliver(firstGrantBody),
    deliver(concurrentReplayBody),
  ]);
  assert.equal(firstDelivery.id, replayedDelivery.id);
  assert.equal(replayedDelivery.grantId, firstGrantBody.id);
  assert.equal(deliveries.size, 1);
});

test("offline intent route verifies the signer but never settles payment", async () => {
  const store = createMemoryStore();
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const account = privateKeyToAccount(`0x${"4".repeat(64)}`);
  const orderResponse = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-2026-00000005",
    },
    body: { amountAtomic: "2500000", expectedPayer: account.address },
  }));
  const order = await orderResponse.json();
  const orderExpiry = Math.floor(Date.parse(order.expiresAt) / 1000);
  const typedData = createPaymentIntentTypedData({
    token: tokenAddress,
    payer: account.address,
    recipient,
    amountAtomic: order.amountAtomic,
    orderNonce: order.orderNonce,
    expiresAt: orderExpiry - 1,
    orderHash: order.orderHash,
  });
  const signature = await account.signTypedData(typedData);
  const payload = encodePaymentIntentForTransport({ token: tokenAddress, typedData, signature });
  const response = await api(apiRequest(`/v1/public/orders/${order.id}/offline-intents`, {
    method: "POST",
    headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { payload },
  }));
  const result = await response.json();
  assert.equal(response.status, 202);
  assert.equal(result.state, "pending");
  assert.equal(result.signatureVerified, true);
  assert.equal(result.paymentSettled, false);
});

test("payment verification rejects mismatches and failures, and a transaction cannot settle two orders", async () => {
  const store = createMemoryStore();
  const payer = "0x3333333333333333333333333333333333333333";
  const amount = 2500000n;
  const txHash = `0x${"e".repeat(64)}`;
  const addressTopic = (value) => `0x${value.slice(2).padStart(64, "0")}`;
  const encodedTransfer = (to, value) => `0xa9059cbb${to.slice(2).padStart(64, "0")}${value.toString(16).padStart(64, "0")}`;
  const rpcState = {
    chainId: "0x66eee",
    tx: {
      hash: txHash,
      to: tokenAddress,
      from: payer,
      value: "0x0",
      input: encodedTransfer(recipient, amount),
    },
    receipt: {
      transactionHash: txHash,
      status: "0x1",
      blockNumber: "0x10",
      logs: [{
        address: tokenAddress,
        topics: [TRANSFER_TOPIC, addressTopic(payer), addressTopic(recipient)],
        data: `0x${amount.toString(16).padStart(64, "0")}`,
      }],
    },
    head: "0x11",
  };
  const fetchImpl = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    const result = {
      eth_chainId: rpcState.chainId,
      eth_getTransactionByHash: rpcState.tx,
      eth_getTransactionReceipt: rpcState.receipt,
      eth_blockNumber: rpcState.head,
    }[method];
    assert.notEqual(result, undefined, `unexpected RPC method ${method}`);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret, fetchImpl, minConfirmations: 2 });
  let invoice = 10;
  async function newOrder() {
    const response = await api(apiRequest("/v1/merchant/orders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${merchantKey}`,
        "content-type": "application/json",
        "idempotency-key": `invoice-2026-matrix-${String(invoice++).padStart(4, "0")}`,
      },
      body: { amountAtomic: amount.toString(), expectedPayer: payer },
    }));
    assert.equal(response.status, 201);
    return response.json();
  }
  async function submit(order) {
    return api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
      method: "POST",
      headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
      body: { transactionHash: txHash },
    }));
  }
  const orderA = await newOrder();
  const correctTx = { ...rpcState.tx };
  const correctReceipt = structuredClone(rpcState.receipt);

  rpcState.chainId = "0x1";
  assert.equal((await submit(orderA)).status, 422, "wrong network must be rejected");
  rpcState.chainId = "0x66eee";

  rpcState.tx = { ...correctTx, to: "0x4444444444444444444444444444444444444444" };
  assert.equal((await submit(orderA)).status, 422, "wrong token contract must be rejected");

  rpcState.tx = { ...correctTx, input: encodedTransfer("0x5555555555555555555555555555555555555555", amount) };
  assert.equal((await submit(orderA)).status, 422, "wrong recipient must be rejected");

  rpcState.tx = { ...correctTx, input: encodedTransfer(recipient, amount + 1n) };
  assert.equal((await submit(orderA)).status, 422, "wrong amount must be rejected");

  rpcState.tx = correctTx;
  rpcState.receipt = { ...correctReceipt, status: "0x0" };
  assert.equal((await submit(orderA)).status, 422, "failed receipt must be rejected");

  rpcState.receipt = correctReceipt;
  rpcState.head = "0x10";
  const insufficient = await submit(orderA);
  assert.equal(insufficient.status, 202, "insufficient confirmations must remain pending");
  assert.equal((await insufficient.json()).confirmations, 1);
  assert.equal((await store.getOrder(orderA.id)).status, "pending");

  rpcState.head = "0x11";
  assert.equal((await submit(orderA)).status, 200);
  const orderB = await newOrder();
  const reusedHash = await submit(orderB);
  assert.equal(reusedHash.status, 409, "a transaction hash cannot settle a second order");
  assert.equal((await reusedHash.json()).error, "transaction_already_claimed");
  assert.equal((await store.getOrder(orderA.id)).status, "confirmed");
  assert.equal((await store.getOrder(orderB.id)).status, "pending");
});
