import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createMerchantApi } from "./merchant-api.js";
import { provisionMerchant } from "./merchant-provisioning.js";
import { createPostgresStore } from "./postgres-store.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { EVM_PRODUCTION_NETWORKS } from "../sdk/evm-payment-networks.js";
import { encodePaymentIntentForTransport, createPaymentIntentTypedData } from "../sdk/payment-intent.js";
import { privateKeyToAccount } from "viem/accounts";
import { paymentAuthorizationMessage } from "../sdk/payment-authorization.js";

const merchantKey = `ajop_${"x".repeat(43)}`;
const customerTokenSecret = "test-only-secret-that-is-at-least-32-bytes";
const tokenAddress = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const shopOrigin = "https://shop.example";

test("merchant provisioning rejects a zero recipient before writing credentials", async () => {
  let writes = 0;
  await assert.rejects(provisionMerchant({
    pool: { query: async () => { writes++; } }, name: "Test shop", chainId: 8453,
    tokenAddress: EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address,
    recipient: `0x${"0".repeat(40)}`, origins: [shopOrigin], environment: "production",
    productionPaymentsEnabled: true,
  }), /recipient must not be the zero address/);
  assert.equal(writes, 0);
});

function createMemoryStore(chainId = 421614) {
  const orders = new Map();
  const idempotency = new Map();
  const offlineClaims = new Map();
  const fulfillmentGrants = new Map();
  const claimedTransactionHashes = new Map();
  const webhookEndpoints = new Map();
  const webhookDeliveries = new Map();
  const merchantSessions = new Map();
  const merchantAccessKeys = new Map();
  const merchantRefunds = new Map();
  const merchantRateLimits = new Map();
  let confirmationClaims = 0;
  let paymentIntakePause = null;
  const merchant = {
    id: "merchant-test",
    name: "Test shop",
    chainId,
    tokenAddress,
    tokenSymbol: "TST",
    tokenDecimals: 6,
    recipient,
    recipientVerifiedAddress: recipient,
    recipientVerifiedAt: "2026-12-17T00:00:00.000Z",
    allowedOrigins: [shopOrigin],
    disabledAt: null,
  };
  return {
    merchant,
    orders,
    merchantAccessKeys,
    async checkDatabase() { return true; },
    async consumeMerchantRateLimit({ merchantId, scope, limit, windowSeconds, now = Date.now() }) {
      const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds;
      const key = `${merchantId}:${scope}:${windowStart}`;
      const hits = (merchantRateLimits.get(key) || 0) + 1;
      merchantRateLimits.set(key, hits);
      return { allowed: hits <= limit, retryAfterSeconds: Math.max(1, windowStart + windowSeconds - Math.floor(now / 1000)) };
    },
    async getPaymentIntakePaused({ defaultPaused = true } = {}) {
      if (paymentIntakePause === null) paymentIntakePause = Boolean(defaultPaused);
      return paymentIntakePause;
    },
    async setPaymentIntakePaused({ paused, actor }) {
      assert.equal(typeof paused, "boolean");
      assert.equal(actor, "operations-bearer");
      paymentIntakePause = paused;
      return { paused, updatedAt: new Date().toISOString(), updatedBy: actor };
    },
    async findMerchantById(id) { return id === merchant.id ? merchant : null; },
    async createMerchantSession({ id, merchantId, expiresAt, accessRole = "owner", accessKeyId = null }) { merchantSessions.set(id, { id, merchantId, expiresAt, accessRole, accessKeyId, revokedAt: null }); },
    async findActiveMerchantSession({ id, merchantId, now }) {
      const session = merchantSessions.get(id);
      if (!session || session.merchantId !== merchantId || session.revokedAt || Date.parse(session.expiresAt) <= now) return null;
      return { ...merchant, accessRole: session.accessRole || "owner", sessionId: id };
    },
    async revokeMerchantSession({ sessionId, merchantId }) {
      const session = merchantSessions.get(sessionId);
      if (!session || session.merchantId !== merchantId || session.revokedAt) return false;
      session.revokedAt = new Date().toISOString();
      return true;
    },
    async revokeAllMerchantSessions({ merchantId }) {
      let count = 0;
      for (const session of merchantSessions.values()) {
        if (session.merchantId === merchantId && !session.revokedAt && Date.parse(session.expiresAt) > Date.now()) {
          session.revokedAt = new Date().toISOString();
          count += 1;
        }
      }
      return count;
    },
    async listMerchantSecurityAudit({ merchantId, limit, offset }) {
      const events = [
        { id: "audit-1", category: "access_key", action: "created", keyId: "key-1", label: "Caja", role: "operator", createdAt: new Date().toISOString() },
        { id: "audit-2", category: "session", action: "revoked_all", keyId: null, label: null, role: null, createdAt: new Date().toISOString() },
      ];
      return { events: events.slice(offset, offset + limit), total: events.length };
    },
    async findMerchantByApiKeyHash(hash) {
      const expected = createHash("sha256").update(merchantKey).digest("hex");
      if (hash === expected) return merchant;
      const key = [...merchantAccessKeys.values()].find((candidate) => candidate.apiKeyHash === hash && !candidate.revokedAt);
      return key ? { ...merchant, accessRole: key.role, accessKeyId: key.id } : null;
    },
    async createMerchantAccessKey(input) {
      const record = { ...input, createdAt: new Date().toISOString(), revokedAt: null };
      merchantAccessKeys.set(input.id, record);
      return { id: record.id, merchantId: record.merchantId, label: record.label, role: record.role, created: true };
    },
    async listMerchantAccessKeys({ merchantId, limit, offset }) {
      const all = [...merchantAccessKeys.values()].filter((key) => key.merchantId === merchantId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { merchantId, accessKeys: all.slice(offset, offset + limit).map(({ id, label, role, createdAt, revokedAt }) => ({ id, label, role, created_at: createdAt, revoked_at: revokedAt })), total: all.length, limit, offset, nextOffset: offset + limit < all.length ? offset + limit : null };
    },
    async revokeMerchantAccessKey({ merchantId, keyId }) {
      const key = merchantAccessKeys.get(keyId);
      if (!key || key.merchantId !== merchantId || key.revokedAt) return { found: false, revokedSessions: 0 };
      key.revokedAt = new Date().toISOString();
      let revokedSessions = 0;
      for (const session of merchantSessions.values()) {
        if (session.merchantId === merchantId && session.accessKeyId === keyId && !session.revokedAt) { session.revokedAt = key.revokedAt; revokedSessions += 1; }
      }
      return { found: true, revokedSessions };
    },
    async createOrGetOrder(input) {
      const key = `${input.merchantId}:${input.idempotencyKey}`;
      if (idempotency.has(key)) return { order: idempotency.get(key), replayed: true };
      const order = { ...input, status: "pending", transactionHash: null, confirmedBlock: null, createdAt: new Date().toISOString() };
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
    async listMerchantOrders({ merchantId, limit, offset, filters = {} }) {
      const all = [...orders.values()].filter((order) => {
        if (order.merchantId !== merchantId) return false;
        if (filters.status && order.status !== filters.status) return false;
        if (filters.orderId && order.id.toLowerCase() !== filters.orderId) return false;
        const created = Date.parse(order.createdAt);
        if (filters.from && created < Date.parse(filters.from)) return false;
        if (filters.to && created >= Date.parse(filters.to)) return false;
        return true;
      }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { orders: all.slice(offset, offset + limit), total: all.length };
    },
    async listMerchantWebhookEndpoints({ merchantId }) {
      return [...webhookEndpoints.values()].filter((endpoint) => endpoint.merchant_id === merchantId);
    },
    async deactivateMerchantWebhookEndpoint({ merchantId, endpointId }) {
      const endpoint = webhookEndpoints.get(endpointId);
      if (!endpoint || endpoint.merchant_id !== merchantId) return null;
      if (!endpoint.active) return { id: endpoint.id, active: false, deactivatedAt: endpoint.deactivated_at, changed: false, stoppedDeliveries: 0 };
      endpoint.active = false;
      endpoint.deactivated_at = new Date().toISOString();
      let stoppedDeliveries = 0;
      for (const delivery of webhookDeliveries.values()) {
        if (delivery.endpoint_id === endpointId && delivery.status === "pending") {
          delivery.status = "dead";
          delivery.last_error_code = "endpoint_deactivated";
          stoppedDeliveries += 1;
        }
      }
      return { id: endpointId, active: false, deactivatedAt: endpoint.deactivated_at, changed: true, stoppedDeliveries };
    },
    async listMerchantWebhookDeliveries({ merchantId, endpointId, limit, offset, status }) {
      const endpoint = webhookEndpoints.get(endpointId);
      if (!endpoint || endpoint.merchant_id !== merchantId) return { endpoint: null, deliveries: [], total: 0 };
      const all = [...webhookDeliveries.values()].filter((delivery) => delivery.endpoint_id === endpointId && delivery.merchant_id === merchantId && (!status || delivery.status === status));
      return { endpoint: { id: endpointId, active: endpoint.active }, deliveries: all.slice(offset, offset + limit), total: all.length };
    },
    async retryMerchantWebhookDelivery({ merchantId, endpointId, deliveryId }) {
      const endpoint = webhookEndpoints.get(endpointId);
      if (!endpoint || endpoint.merchant_id !== merchantId) return { found: false };
      if (!endpoint.active) return { found: true, retryable: false, reason: "endpoint_inactive" };
      const delivery = webhookDeliveries.get(deliveryId);
      if (!delivery || delivery.endpoint_id !== endpointId || delivery.merchant_id !== merchantId) return { found: false };
      if (delivery.status !== "dead") return { found: true, retryable: false, reason: `delivery_${delivery.status}` };
      delivery.status = "pending";
      delivery.attempts = 0;
      delivery.manual_retries += 1;
      delivery.next_attempt_at = new Date().toISOString();
      delivery.last_http_status = null;
      delivery.last_error_code = null;
      return { found: true, retryable: true, status: "pending", manualRetries: delivery.manual_retries };
    },
    async createMerchantRefundIntent({ id, merchantId, orderId, amountAtomic, expiresAt }) {
      const order = orders.get(orderId);
      if (!order || order.merchantId !== merchantId) return { ok: false, reason: "order_not_found" };
      if (order.status !== "confirmed") return { ok: false, reason: "order_not_confirmed" };
      const payerAddress = order.payer || order.expectedPayer;
      if (!payerAddress) return { ok: false, reason: "original_payer_unavailable" };
      const used = [...merchantRefunds.values()].filter((refund) => refund.orderId === orderId && (refund.status === "confirmed" || (refund.status === "pending" && (Date.parse(refund.expiresAt) > Date.now() || refund.submittedTransactionHash)))).reduce((sum, refund) => sum + BigInt(refund.amountAtomic), 0n);
      if (BigInt(amountAtomic) + used > BigInt(order.amountAtomic)) return { ok: false, reason: "refund_exceeds_remaining_amount" };
      const refund = { id, merchantId, orderId, status: "pending", chainId: order.chainId, tokenAddress: order.tokenAddress, recipient: payerAddress, amountAtomic, submittedTransactionHash: null, transactionHash: null, senderAddress: null, blockNumber: null, expiresAt, createdAt: new Date().toISOString() };
      merchantRefunds.set(id, refund);
      return { ok: true, refund };
    },
    async listMerchantRefunds({ merchantId, orderId }) { return [...merchantRefunds.values()].filter((refund) => refund.merchantId === merchantId && refund.orderId === orderId); },
    async getMerchantRefund({ merchantId, refundId }) {
      const refund = merchantRefunds.get(refundId);
      return refund?.merchantId === merchantId
        ? { ...refund, payerAddress: refund.recipient, merchantPaymentAddress: orders.get(refund.orderId)?.recipient }
        : null;
    },
    async cancelMerchantRefundIntent({ merchantId, refundId }) {
      const refund = merchantRefunds.get(refundId);
      if (!refund || refund.merchantId !== merchantId || refund.status !== "pending" || refund.submittedTransactionHash) return false;
      refund.status = "cancelled";
      return true;
    },
    async rejectMerchantRefundIntent({ merchantId, refundId, transactionHash, resolutionCode }) {
      const refund = merchantRefunds.get(refundId);
      if (!refund || refund.merchantId !== merchantId || refund.status !== "pending" || refund.submittedTransactionHash !== transactionHash) return false;
      refund.status = "cancelled";
      refund.resolutionCode = resolutionCode;
      return true;
    },
    async recordPendingMerchantRefundTransaction({ merchantId, refundId, transactionHash }) {
      const refund = merchantRefunds.get(refundId);
      if (!refund || refund.merchantId !== merchantId || refund.status !== "pending" || (refund.submittedTransactionHash && refund.submittedTransactionHash !== transactionHash)) return false;
      refund.submittedTransactionHash = transactionHash;
      return true;
    },
    async confirmMerchantRefund({ merchantId, refundId, transactionHash, senderAddress, blockNumber }) {
      const refund = merchantRefunds.get(refundId);
      if (!refund || refund.merchantId !== merchantId) return { found: false };
      if (refund.status === "confirmed" && refund.transactionHash === transactionHash) return { found: true, confirmed: true, replayed: true };
      if (refund.status !== "pending" || refund.submittedTransactionHash !== transactionHash) return { found: true, confirmed: false };
      refund.status = "confirmed";
      refund.transactionHash = transactionHash;
      refund.senderAddress = senderAddress;
      refund.blockNumber = blockNumber;
      refund.confirmedAt = new Date().toISOString();
      return { found: true, confirmed: true, replayed: false };
    },
    async cancelPendingOrder({ merchantId, orderId }) {
      const order = orders.get(orderId);
      if (!order || order.merchantId !== merchantId) return { order: null, changed: false };
      let changed = false;
      if (order.status === "pending" && !order.submittedTransactionHash) {
        order.status = Date.parse(order.expiresAt) <= Date.now() ? "expired" : "cancelled";
        changed = true;
      }
      return { order: { ...order }, changed };
    },
    async getOrderForCors(id) {
      return orders.has(id) ? { id, allowedOrigins: merchant.allowedOrigins } : null;
    },
    async expireOrder(id) {
      const order = orders.get(id);
      if (order && !order.submittedTransactionHash) order.status = "expired";
    },
    async recordPendingTransaction({ orderId, transactionHash }) {
      const order = orders.get(orderId);
      if (!order || order.status !== "pending") return false;
      if (order.submittedTransactionHash && order.submittedTransactionHash !== transactionHash) return false;
      if (!order.submittedTransactionHash && Date.parse(order.expiresAt) <= Date.now()) return false;
      order.submittedTransactionHash = transactionHash;
      return true;
    },
    async claimTransactionAndConfirm({ orderId, transactionHash, blockNumber, payer, allowExpired = false }) {
      confirmationClaims += 1;
      const order = orders.get(orderId);
      if (!order || (order.status !== "pending" && !(allowExpired && order.status === "expired"))) return false;
      if (order.submittedTransactionHash && order.submittedTransactionHash !== transactionHash) return false;
      if (!allowExpired && !order.submittedTransactionHash && Date.parse(order.expiresAt) <= Date.now()) return false;
      const existingClaim = claimedTransactionHashes.get(transactionHash.toLowerCase());
      if (existingClaim && existingClaim !== orderId) return false;
      claimedTransactionHashes.set(transactionHash.toLowerCase(), orderId);
      order.status = "confirmed";
      order.transactionHash = transactionHash;
      order.submittedTransactionHash = transactionHash;
      order.confirmedBlock = blockNumber;
      order.payer = payer || order.expectedPayer;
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
    seedWebhookEndpoint(endpoint) { webhookEndpoints.set(endpoint.id, endpoint); },
    seedWebhookDelivery(delivery) { webhookDeliveries.set(delivery.id, delivery); },
    getWebhookEndpoint(id) { return webhookEndpoints.get(id); },
    getWebhookDelivery(id) { return webhookDeliveries.get(id); },
    seedOrder(order) { orders.set(order.id, order); },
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

test("authenticated merchant API routes enforce persistent rate limits and advertise retry time", async () => {
  const store = createMemoryStore();
  const api = createMerchantApi({
    store,
    rpcUrl: "https://rpc.example",
    customerTokenSecret,
    now: () => 1_800_000_000_000,
    merchantRateLimits: { merchant_general: { limit: 1, windowSeconds: 60 } },
  });
  const request = () => apiRequest("/v1/merchant/session", { headers: { authorization: `Bearer ${merchantKey}` } });
  assert.equal((await api(request())).status, 200);
  const limited = await api(request());
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
  assert.equal((await limited.json()).error, "merchant_rate_limit_exceeded");
});

test("merchant API fails closed when persistent rate-limit storage is unavailable", async () => {
  const store = createMemoryStore();
  store.consumeMerchantRateLimit = async () => { throw new Error("database unavailable"); };
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const response = await api(apiRequest("/v1/merchant/session", { headers: { authorization: `Bearer ${merchantKey}` } }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "merchant_rate_limit_unavailable");
});

test("merchant webhook management is owner-scoped and never returns endpoint paths, payloads, or signing credentials", async () => {
  const store = createMemoryStore();
  const endpointId = "a0b4a674-dbc1-4c31-a017-1e68c682e42d";
  const deliveryId = "b0b4a674-dbc1-4c31-a017-1e68c682e42d";
  store.seedWebhookEndpoint({
    id: endpointId,
    merchant_id: store.merchant.id,
    url: "https://merchant.example/private/path?token=must-not-leak",
    signing_secret_ciphertext: "ciphertext-must-not-leak",
    event_types: ["order.confirmed"],
    active: true,
    created_at: new Date("2026-12-12T12:00:00Z"),
    deactivated_at: null,
  });
  store.seedWebhookDelivery({
    id: deliveryId,
    endpoint_id: endpointId,
    merchant_id: store.merchant.id,
    event_type: "order.confirmed",
    order_id: "c0b4a674-dbc1-4c31-a017-1e68c682e42d",
    payload: { secret: "payload-must-not-leak" },
    status: "dead",
    attempts: 10,
    manual_retries: 0,
    next_attempt_at: new Date("2026-12-12T12:00:00Z"),
    last_http_status: 503,
    last_error_code: "http_503",
    created_at: new Date("2026-12-12T12:00:00Z"),
    delivered_at: null,
  });
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const headers = { authorization: `Bearer ${merchantKey}` };

  const unauthenticated = await api(apiRequest("/v1/merchant/webhooks"));
  assert.equal(unauthenticated.status, 401);

  const listed = await api(apiRequest("/v1/merchant/webhooks", { headers }));
  assert.equal(listed.status, 200);
  const listBody = await listed.text();
  assert.match(listBody, /merchant\.example/);
  assert.doesNotMatch(listBody, /private\/path|token=|ciphertext/);

  const history = await api(apiRequest(`/v1/merchant/webhooks/${endpointId}/deliveries`, { headers }));
  assert.equal(history.status, 200);
  const historyBody = await history.text();
  assert.match(historyBody, /http_503/);
  assert.doesNotMatch(historyBody, /payload-must-not-leak|private\/path|ciphertext/);

  const retried = await api(apiRequest(`/v1/merchant/webhooks/${endpointId}/deliveries/${deliveryId}/retry`, { method: "POST", headers }));
  assert.equal(retried.status, 200);
  assert.deepEqual(await retried.json(), { deliveryId, status: "pending", manualRetries: 1 });
  assert.equal(store.getWebhookDelivery(deliveryId).status, "pending");
  assert.equal(store.getWebhookDelivery(deliveryId).manual_retries, 1);

  const deactivated = await api(apiRequest(`/v1/merchant/webhooks/${endpointId}`, { method: "DELETE", headers }));
  assert.equal(deactivated.status, 200);
  assert.equal((await deactivated.json()).active, false);
  const retryAfterDeactivation = await api(apiRequest(`/v1/merchant/webhooks/${endpointId}/deliveries/${deliveryId}/retry`, { method: "POST", headers }));
  assert.equal(retryAfterDeactivation.status, 409);
  assert.equal((await retryAfterDeactivation.json()).error, "webhook_endpoint_inactive");

  const foreign = createMemoryStore();
  foreign.merchant.id = "different-merchant";
  const foreignApi = createMerchantApi({ store: foreign, rpcUrl: "https://rpc.example", customerTokenSecret });
  const crossMerchant = await foreignApi(apiRequest(`/v1/merchant/webhooks/${endpointId}/deliveries`, { headers }));
  assert.equal(crossMerchant.status, 404);
});

test("merchant refunds reserve the order balance and verify a separate outgoing transfer", async () => {
  const store = createMemoryStore();
  const orderId = "d0b4a674-dbc1-4c31-a017-1e68c682e42d";
  const payer = "0x3333333333333333333333333333333333333333";
  const refundHash = `0x${"e".repeat(64)}`;
  const refundAmount = 600000n;
  const word = (value) => value.slice(2).padStart(64, "0");
  const txInput = `0xa9059cbb${word(payer)}${refundAmount.toString(16).padStart(64, "0")}`;
  const addressTopic = (value) => `0x${word(value)}`;
  const fetchImpl = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    const result = {
      eth_chainId: "0x66eee",
      eth_getTransactionByHash: { hash: refundHash, to: tokenAddress, from: recipient, value: "0x0", input: txInput },
      eth_getTransactionReceipt: { transactionHash: refundHash, status: "0x1", blockNumber: "0x20", logs: [{ address: tokenAddress, topics: [TRANSFER_TOPIC, addressTopic(recipient), addressTopic(payer)], data: `0x${refundAmount.toString(16).padStart(64, "0")}` }] },
      eth_blockNumber: "0x21",
    }[method];
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
  };
  store.seedOrder({ id: orderId, merchantId: store.merchant.id, status: "confirmed", chainId: 421614, tokenAddress, recipient, amountAtomic: "1000000", expectedPayer: null, payer, transactionHash: `0x${"a".repeat(64)}`, createdAt: new Date().toISOString() });
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret, fetchImpl, minConfirmations: 2 });
  const auth = { authorization: `Bearer ${merchantKey}` };
  const intentResponse = await api(apiRequest(`/v1/merchant/orders/${orderId}/refunds`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { amountAtomic: refundAmount.toString() },
  }));
  assert.equal(intentResponse.status, 201);
  const intent = await intentResponse.json();
  assert.equal(intent.recipient, payer);
  assert.match(intent.instructions, /solo reserva el importe/);

  const submitted = await api(apiRequest(`/v1/merchant/refunds/${intent.id}/transactions`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { transactionHash: refundHash },
  }));
  assert.equal(submitted.status, 200);
  const submittedBody = await submitted.json();
  assert.equal(submittedBody.status, "confirmed");
  assert.equal(submittedBody.senderAddress, recipient);

  const replay = await api(apiRequest(`/v1/merchant/refunds/${intent.id}/transactions`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { transactionHash: refundHash },
  }));
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);

  const overRefund = await api(apiRequest(`/v1/merchant/orders/${orderId}/refunds`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { amountAtomic: "500000" },
  }));
  assert.equal(overRefund.status, 409);
  assert.equal((await overRefund.json()).error, "refund_exceeds_remaining_amount");

  const mismatchIntentResponse = await api(apiRequest(`/v1/merchant/orders/${orderId}/refunds`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { amountAtomic: "100000" },
  }));
  const mismatchIntent = await mismatchIntentResponse.json();
  const mismatch = await api(apiRequest(`/v1/merchant/refunds/${mismatchIntent.id}/transactions`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { transactionHash: `0x${"f".repeat(64)}` },
  }));
  assert.equal(mismatch.status, 422);
  assert.equal((await store.getMerchantRefund({ merchantId: store.merchant.id, refundId: mismatchIntent.id })).status, "cancelled");

  const secondIntentResponse = await api(apiRequest(`/v1/merchant/orders/${orderId}/refunds`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: { amountAtomic: "300000" },
  }));
  const secondIntent = await secondIntentResponse.json();
  assert.equal(secondIntentResponse.status, 201);
  const cancelled = await api(apiRequest(`/v1/merchant/refunds/${secondIntent.id}`, { method: "DELETE", headers: auth }));
  assert.equal(cancelled.status, 200);
  assert.equal((await cancelled.json()).status, "cancelled");
});

test("production intake cannot open during an RPC outage but can always be paused", async () => {
  const store = createMemoryStore(8453);
  const operationsBearerToken = `ops_${"x".repeat(40)}`;
  let healthy = false;
  const api = createMerchantApi({ store, paymentMode: "production", paymentsPaused: true,
    networkRegistry: EVM_PRODUCTION_NETWORKS,
    rpcUrls: { 8453: ["https://base-a.example", "https://base-b.example"] },
    customerTokenSecret, operationsBearerToken,
    fetchImpl: async (_url, init) => {
      if (!healthy) throw Error("unavailable");
      const { id, method } = JSON.parse(init.body);
      const result = method === "eth_chainId" ? "0x2105" : method === "eth_getCode" ? "0x6001" :
        method === "eth_call" ? "0x06" : { number: "0x100", hash: `0x${"a".repeat(64)}` };
      return Response.json({ jsonrpc: "2.0", id, result });
    } });
  const control = paused => api(apiRequest("/v1/operations/payment-intake", { method: "POST",
    headers: { authorization: `Bearer ${operationsBearerToken}`, "content-type": "application/json" }, body: { paused } }));
  const denied = await control(false);
  assert.equal(denied.status, 503);
  assert.equal((await denied.json()).error, "production_readiness_required");
  assert.equal(await store.getPaymentIntakePaused({ defaultPaused: true }), true);
  healthy = true;
  assert.equal((await control(false)).status, 200);
  healthy = false;
  assert.equal((await control(true)).status, 200);
  assert.equal(await store.getPaymentIntakePaused({ defaultPaused: false }), true);
});

test("production readiness rejects two URLs on the same RPC origin", async () => {
  const api = createMerchantApi({ store: createMemoryStore(8453), paymentMode: "production",
    networkRegistry: EVM_PRODUCTION_NETWORKS,
    rpcUrls: { 8453: ["https://base.example/a", "https://base.example/b"] }, customerTokenSecret,
    fetchImpl: async (_url, init) => {
      const { id, method } = JSON.parse(init.body);
      const result = method === "eth_chainId" ? "0x2105" : method === "eth_getCode" ? "0x6001" :
        method === "eth_call" ? "0x06" : { number: "0x100", hash: `0x${"a".repeat(64)}` };
      return Response.json({ jsonrpc: "2.0", id, result });
    } });
  const response = await api(apiRequest("/readyz"));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).networks[0].productionProviderDiversity, false);
});

test("readiness endpoint checks every configured RPC chain without exposing RPC URLs", async () => {
  const store = createMemoryStore(8453);
  const api = createMerchantApi({
    store,
    rpcUrls: { 8453: ["https://base-a.example/key-a", "https://base-b.example/key-b"] },
    networkRegistry: EVM_PRODUCTION_NETWORKS,
    paymentMode: "production",
    customerTokenSecret,
    fetchImpl: async (_url, init) => {
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      assert.ok(init.signal instanceof AbortSignal);
      const { id, method } = JSON.parse(init.body);
      const result = method === "eth_chainId" ? "0x2105"
        : method === "eth_getCode" ? "0x60016000"
          : method === "eth_call" ? "0x6"
            : method === "eth_getBlockByNumber" ? { number: "0x100", hash: `0x${"a".repeat(64)}` }
            : null;
      assert.notEqual(result, null);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
    },
  });
  const ready = await api(apiRequest("/readyz"));
  const body = await ready.json();
  assert.equal(ready.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.paymentMode, "production");
  assert.equal(body.productionPaymentsEnabled, true);
  assert.equal(body.paymentsPaused, true, "production API defaults to the closed intake state");
  assert.equal(body.databaseHealthy, true);
  assert.equal(body.networks[0].rpcEndpointsHealthy, 2);
  assert.equal(body.networks[0].productionTokenContractsVerified, true);
  assert.equal(body.networks[0].productionFinalitySupported, true);
  assert.equal(body.networks[0].tokenAllowlist[0].symbol, "USDC");
  assert.doesNotMatch(JSON.stringify(body), /key-a|key-b/);
  store.checkDatabase = async () => false;
  const unavailable = await api(apiRequest("/readyz"));
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).databaseHealthy, false);
  store.checkDatabase = async () => { throw new Error("private connection detail"); };
  const failedProbe = await api(apiRequest("/readyz"));
  assert.equal(failedProbe.status, 503);
  const failedBody = await failedProbe.text();
  assert.match(failedBody, /"databaseHealthy":false/);
  assert.doesNotMatch(failedBody, /private connection detail/);
});

test("production order creation rejects an unverified or changed recipient", async () => {
  const store = createMemoryStore(8453);
  store.merchant.tokenAddress = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address;
  const api = createMerchantApi({ store, customerTokenSecret, paymentMode: "production", paymentsPaused: false,
    networkRegistry: EVM_PRODUCTION_NETWORKS, rpcUrls: { 8453: ["https://base-a.example", "https://base-b.example"] } });
  for (const address of [null, `0x${"9".repeat(40)}`]) {
    store.merchant.recipientVerifiedAddress = address;
    const response = await api(apiRequest("/v1/merchant/orders", { method: "POST",
      headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "recipient-proof-test-001" },
      body: { amountAtomic: "2500000" } }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "merchant_recipient_unverified");
  }
});

test("production readiness rejects missing USDC bytecode and wrong token decimals", async () => {
  const store = createMemoryStore(8453);
  let contractResult = "0x";
  let decimalsResult = "0x6";
  let finalizedTagSupported = true;
  const api = createMerchantApi({
    store,
    rpcUrls: { 8453: ["https://base-a.example"] },
    networkRegistry: EVM_PRODUCTION_NETWORKS,
    paymentMode: "production",
    customerTokenSecret,
    fetchImpl: async (_url, init) => {
      const { id, method } = JSON.parse(init.body);
      const result = method === "eth_chainId" ? "0x2105"
        : method === "eth_getCode" ? contractResult
          : method === "eth_call" ? decimalsResult
            : method === "eth_getBlockByNumber" ? finalizedTagSupported ? { number: "0x100", hash: `0x${"a".repeat(64)}` } : null
            : null;
      assert.notEqual(result, null);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
    },
  });

  const missingCode = await api(apiRequest("/readyz"));
  assert.equal(missingCode.status, 503);
  assert.equal((await missingCode.json()).networks[0].productionTokenContractsVerified, false);

  contractResult = "0x60016000";
  decimalsResult = "0x12";
  const wrongDecimals = await api(apiRequest("/readyz"));
  assert.equal(wrongDecimals.status, 503);
  assert.equal((await wrongDecimals.json()).networks[0].productionTokenContractsVerified, false);

  decimalsResult = "0x6";
  finalizedTagSupported = false;
  const noFinalizedTag = await api(apiRequest("/readyz"));
  assert.equal(noFinalizedTag.status, 503);
  assert.equal((await noFinalizedTag.json()).networks[0].productionFinalitySupported, false);
});

test("merchant orders use the selected testnet RPC and reject unconfigured or production chains", async () => {
  const store = createMemoryStore(84532);
  const urls = [];
  const api = createMerchantApi({
    store,
    rpcUrls: { 421614: "https://arb-rpc.example", 84532: "https://base-rpc.example" },
    customerTokenSecret,
    fetchImpl: async (url, init) => {
      urls.push(String(url));
      const { id, method } = JSON.parse(init.body);
      const result = method === "eth_chainId" ? "0x14a34" : null;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
    },
  });
  const created = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-2026-base-testnet",
    },
    body: { amountAtomic: "2500000" },
  }));
  const order = await created.json();
  assert.equal(created.status, 201);
  assert.equal(order.chainId, 84532);
  assert.equal(order.environment, "testnet");
  assert.equal(order.tokenSymbol, "TST");
  assert.equal(order.tokenDecimals, 6);

  const submitted = await api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: `0x${"d".repeat(64)}` },
  }));
  assert.equal(submitted.status, 422, "missing test transaction should fail verification");
  assert.ok(urls.length > 0);
  assert.ok(urls.every((url) => url === "https://base-rpc.example"), "verification must use the order's Base Sepolia RPC");

  const unconfiguredApi = createMerchantApi({
    store,
    rpcUrls: { 421614: "https://arb-rpc.example" },
    customerTokenSecret,
  });
  const unconfigured = await unconfiguredApi(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-2026-base-unconfigured",
    },
    body: { amountAtomic: "2500000" },
  }));
  assert.equal(unconfigured.status, 503);
  assert.equal((await unconfigured.json()).error, "merchant_chain_rpc_not_configured");

  store.merchant.chainId = 1;
  const production = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantKey}`,
      "content-type": "application/json",
      "idempotency-key": "invoice-2026-production-blocked",
    },
    body: { amountAtomic: "2500000" },
  }));
  assert.equal(production.status, 503);
  assert.equal((await production.json()).error, "merchant_chain_not_supported");
});

test("Base production accepts only native USDC and requires concordant evidence from both RPC providers", async () => {
  const usdc = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address;
  const store = createMemoryStore(8453);
  store.merchant.tokenAddress = usdc;
  let txHash = `0x${"e".repeat(64)}`;
  const blockHash = `0x${"f".repeat(64)}`;
  const testAccount = privateKeyToAccount(`0x${"11".repeat(32)}`);
  const payer = testAccount.address.toLowerCase();
  const amount = 2_500_000n;
  const input = `0xa9059cbb${recipient.slice(2).padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`;
  const addressTopic = (value) => `0x${value.slice(2).padStart(64, "0")}`;
  const methods = [];
  let finalizedNumber = "0x1ef";
  let blockTimestamp = `0x${(Math.floor(Date.now() / 1000) - 10).toString(16)}`;
  let rpcUnavailable = false;
  const queriedProviders = new Set();
  const fetchImpl = async (url, init) => {
    if (rpcUnavailable) throw new Error("provider secret must not be exposed");
    queriedProviders.add(String(url));
    const { id, method, params } = JSON.parse(init.body);
    methods.push(method);
    const result = method === "eth_chainId" ? "0x2105"
      : method === "eth_getTransactionByHash" ? { hash: txHash, blockHash, to: usdc, from: payer, value: "0x0", input }
        : method === "eth_getTransactionReceipt" ? {
          transactionHash: txHash, status: "0x1", blockNumber: "0x1f0", blockHash,
          logs: [{ address: usdc, topics: [TRANSFER_TOPIC, addressTopic(payer), addressTopic(recipient)], data: `0x${amount.toString(16).padStart(64, "0")}`, blockNumber: "0x1f0", blockHash }],
        }
          : method === "eth_getBlockByNumber" && params[0] === "latest" ? { number: "0x200", hash: `0x${"a".repeat(64)}` }
            : method === "eth_getBlockByNumber" && params[0] === "finalized" ? { number: finalizedNumber, hash: `0x${"b".repeat(64)}` }
              : method === "eth_getBlockByNumber" && params[0] === "0x1f0" ? { number: "0x1f0", hash: blockHash, timestamp: blockTimestamp }
                : undefined;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const api = createMerchantApi({
    store,
    rpcUrls: { 8453: ["https://base-primary.example", "https://base-backup.example"] },
    networkRegistry: EVM_PRODUCTION_NETWORKS,
    customerTokenSecret,
    fetchImpl,
    minConfirmations: 12,
  });
  const created = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "base-usdc-production-order-1" },
    body: { amountAtomic: amount.toString(), expectedPayer: payer },
  }));
  assert.equal(created.status, 201);
    const selfOrder = await api(apiRequest("/v1/merchant/orders", {
      method: "POST", headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "base-self-payment" },
      body: { amountAtomic: amount.toString(), expectedPayer: recipient },
    }));
    assert.equal(selfOrder.status, 400);
    const savedRecipient = store.merchant.recipient;
    store.merchant.recipient = `0x${"0".repeat(40)}`;
    const zeroOrder = await api(apiRequest("/v1/merchant/orders", {
      method: "POST", headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "base-zero-recipient" },
      body: { amountAtomic: amount.toString(), expectedPayer: payer },
    }));
    assert.equal(zeroOrder.status, 503);
    store.merchant.recipient = savedRecipient;
  const order = await created.json();
  store.orders.get(order.id).createdAt = new Date(Date.now() - 20_000).toISOString();
  assert.equal(order.chainId, 8453);
  assert.equal(order.tokenAddress.toLowerCase(), usdc.toLowerCase());
  const payerAuthorization = await testAccount.signMessage({ message: paymentAuthorizationMessage(order, txHash) });
  rpcUnavailable = true;
  const unavailable = await api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST", headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: txHash, payerAuthorization },
  }));
  assert.equal(unavailable.status, 503, "temporary RPC failure must be retryable");
  rpcUnavailable = false;
  const unauthorized = await api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST", headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: txHash },
  }));
  assert.equal(unauthorized.status, 422, "a public transaction hash alone cannot settle a production order");

  const submitted = await api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: txHash, payerAuthorization },
  }));
  assert.equal(submitted.status, 202, "12 latest confirmations do not settle before Base finalizes the block");
  assert.equal((await submitted.json()).finalityStatus, "awaiting_finality");
  store.orders.get(order.id).expiresAt = new Date(Date.now() - 1000).toISOString();
  const stillPending = await api(apiRequest(`/v1/public/orders/${order.id}`, {
    headers: { authorization: `Bearer ${order.customerToken}` },
  }));
  assert.equal(stillPending.status, 200);
  assert.equal((await stillPending.json()).status, "pending", "an on-time submitted transaction remains verifiable after order TTL");
  finalizedNumber = "0x1f0";
  const finalized = await api(apiRequest(`/v1/public/orders/${order.id}/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${order.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: txHash, payerAuthorization },
  }));
  assert.equal(finalized.status, 200);
  assert.equal((await finalized.json()).finalityStatus, "finalized");
  assert.ok(methods.includes("eth_chainId"));
  assert.deepEqual([...queriedProviders].sort(), ["https://base-backup.example", "https://base-primary.example"]);

  const recoveryOrderResponse = await api(apiRequest("/v1/merchant/orders", {
    method: "POST", headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "base-usdc-recovery-order-2" },
    body: { amountAtomic: amount.toString(), expectedPayer: payer },
  }));
  const recoveryOrder = await recoveryOrderResponse.json();
  const storedRecovery = store.orders.get(recoveryOrder.id);
  storedRecovery.createdAt = new Date(Date.now() - 120_000).toISOString();
  storedRecovery.expiresAt = new Date(Date.now() - 30_000).toISOString();
  storedRecovery.status = "expired";
  txHash = `0x${"d".repeat(64)}`;
  const recoverySignature = await testAccount.signMessage({ message: paymentAuthorizationMessage(recoveryOrder, txHash) });
  const recover = () => api(apiRequest(`/v1/public/orders/${recoveryOrder.id}/transactions`, {
    method: "POST", headers: { authorization: `Bearer ${recoveryOrder.customerToken}`, "content-type": "application/json" },
    body: { transactionHash: txHash, payerAuthorization: recoverySignature },
  }));
  assert.equal((await recover()).status, 422, "a transfer included after expiry must not settle an expired order");
  blockTimestamp = `0x${(Math.floor(Date.now() / 1000) - 60).toString(16)}`;
  assert.equal((await recover()).status, 200, "an in-window transfer indexed after expiry can be reconciled");
  assert.equal(storedRecovery.status, "confirmed");

  store.merchant.tokenAddress = tokenAddress;
  const wrongToken = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "base-usdc-production-wrong-token" },
    body: { amountAtomic: amount.toString() },
  }));
  assert.equal(wrongToken.status, 503);
  assert.equal((await wrongToken.json()).error, "merchant_token_not_supported_on_chain");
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

test("global payment pause prevents new orders and tells existing checkouts to stop intake", async () => {
  const store = createMemoryStore();
  const operationsBearerToken = `ops_${"x".repeat(40)}`;
  const liveApi = createMerchantApi({
    store,
    rpcUrl: "https://rpc.example",
    customerTokenSecret,
    operationsBearerToken,
    fetchImpl: async (_url, init) => {
      const { id } = JSON.parse(init.body);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: "0x66eee" }), { status: 200 });
    },
  });
  const created = await liveApi(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "pause-control-order-0001" },
    body: { amountAtomic: "2500000" },
  }));
  assert.equal(created.status, 201);
  const order = await created.json();

  const deniedControl = await liveApi(apiRequest("/v1/operations/payment-intake", { headers: { authorization: `Bearer ${"z".repeat(43)}` } }));
  assert.equal(deniedControl.status, 401);
  const beforePause = await liveApi(apiRequest("/v1/operations/payment-intake", { headers: { authorization: `Bearer ${operationsBearerToken}` } }));
  assert.deepEqual(await beforePause.json(), { paused: false });
  const pauseResponse = await liveApi(apiRequest("/v1/operations/payment-intake", {
    method: "POST",
    headers: { authorization: `Bearer ${operationsBearerToken}`, "content-type": "application/json" },
    body: { paused: true },
  }));
  assert.equal(pauseResponse.status, 200);
  assert.equal((await pauseResponse.json()).paused, true);

  const blocked = await liveApi(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "pause-control-order-0002" },
    body: { amountAtomic: "2500000" },
  }));
  assert.equal(blocked.status, 503);
  assert.equal((await blocked.json()).error, "payments_paused");

  const checkout = await liveApi(apiRequest(`/v1/public/orders/${order.id}`, {
    headers: { authorization: `Bearer ${order.customerToken}`, origin: shopOrigin },
  }));
  assert.equal(checkout.status, 200);
  assert.equal((await checkout.json()).paymentsPaused, true);

  const ready = await liveApi(apiRequest("/readyz"));
  const readyBody = await ready.json();
  assert.equal(ready.status, 200, JSON.stringify(readyBody));
  assert.equal(readyBody.paymentsPaused, true);
  assert.equal(readyBody.paymentControlHealthy, true);

  const restartedApi = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret, operationsBearerToken });
  const persistedState = await restartedApi(apiRequest("/v1/operations/payment-intake", { headers: { authorization: `Bearer ${operationsBearerToken}` } }));
  assert.deepEqual(await persistedState.json(), { paused: true });
});

test("missing persisted payment-control state fails readiness and new order intake closed", async () => {
  const store = createMemoryStore();
  store.getPaymentIntakePaused = async () => { throw new Error("control_table_missing"); };
  const api = createMerchantApi({
    store,
    rpcUrl: "https://rpc.example",
    customerTokenSecret,
    fetchImpl: async (_url, init) => {
      const { id } = JSON.parse(init.body);
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: "0x66eee" }), { status: 200 });
    },
  });
  const ready = await api(apiRequest("/readyz"));
  const readyBody = await ready.json();
  assert.equal(ready.status, 503);
  assert.equal(readyBody.paymentControlHealthy, false);
  assert.equal(readyBody.paymentsPaused, true);

  const order = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "pause-control-unavailable" },
    body: { amountAtomic: "10" },
  }));
  assert.equal(order.status, 503);
  assert.equal((await order.json()).error, "payment_intake_control_unavailable");
});

test("merchant order list supports authenticated JSON and CSV export without exposing customer tokens", async () => {
  const store = createMemoryStore();
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const created = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "merchant-list-export-0001" },
    body: { amountAtomic: "2500000" },
  }));
  assert.equal(created.status, 201);
  const firstOrder = await created.json();
  const secondCreated = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "merchant-list-export-0002" },
    body: { amountAtomic: "5000000" },
  }));
  const secondOrder = await secondCreated.json();
  await api(apiRequest(`/v1/merchant/orders/${secondOrder.id}/cancel`, {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}` },
  }));

  const json = await api(apiRequest("/v1/merchant/orders?limit=10&offset=0", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const list = await json.json();
  assert.equal(json.status, 200);
  assert.equal(list.total, 2);
  assert.ok(list.orders.some((order) => order.amountAtomic === "2500000"));
  assert.equal(list.orders.some((order) => "customerToken" in order), false);

  const filtered = await api(apiRequest(`/v1/merchant/orders?status=cancelled&orderId=${secondOrder.id}&from=2026-01-01T00%3A00%3A00.000Z`, {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const filteredBody = await filtered.json();
  assert.equal(filtered.status, 200);
  assert.equal(filteredBody.total, 1);
  assert.equal(filteredBody.orders[0].id, secondOrder.id);
  assert.equal(filteredBody.orders[0].status, "cancelled");

  const filteredCsv = await api(apiRequest(`/v1/merchant/orders?format=csv&status=cancelled&orderId=${secondOrder.id}`, {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const filteredCsvText = await filteredCsv.text();
  assert.match(filteredCsvText, new RegExp(secondOrder.id));
  assert.doesNotMatch(filteredCsvText, new RegExp(firstOrder.id));

  const csv = await api(apiRequest("/v1/merchant/orders?format=csv", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const csvText = await csv.text();
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv/);
  assert.match(csvText, /id,createdAt,status,chainId/);
  assert.doesNotMatch(csvText, /customerToken|ajop_[x-z]+/);

  const unauthorized = await api(apiRequest("/v1/merchant/orders"));
  assert.equal(unauthorized.status, 401);
  const invalidPagination = await api(apiRequest("/v1/merchant/orders?limit=501", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(invalidPagination.status, 400);
  const invalidStatus = await api(apiRequest("/v1/merchant/orders?status=refunded", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(invalidStatus.status, 400);
  const invalidRange = await api(apiRequest("/v1/merchant/orders?from=2026-12-02T00:00:00.000Z&to=2026-12-01T00:00:00.000Z", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(invalidRange.status, 400);
  const invalidCalendarDate = await api(apiRequest("/v1/merchant/orders?from=2026-02-30T00:00:00.000Z", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(invalidCalendarDate.status, 400);
});

test("merchant can cancel an unsubmitted pending order idempotently but not after payment submission", async () => {
  const store = createMemoryStore();
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const created = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "merchant-cancel-order-0001" },
    body: { amountAtomic: "2500000" },
  }));
  const order = await created.json();
  assert.equal(created.status, 201);

  const cancel = () => api(apiRequest(`/v1/merchant/orders/${order.id}/cancel`, {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const cancelled = await cancel();
  assert.equal(cancelled.status, 200);
  const cancelledBody = await cancelled.json();
  assert.equal(cancelledBody.status, "cancelled");
  assert.equal(cancelledBody.replayed, false);
  assert.match(cancelledBody.latePaymentNote, /no puede revertirse/);
  assert.equal((await cancel()).status, 200, "repeat cancellation should return the already-cancelled order");

  const second = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "content-type": "application/json", "idempotency-key": "merchant-cancel-order-0002" },
    body: { amountAtomic: "2500000" },
  }));
  const secondOrder = await second.json();
  await store.recordPendingTransaction({ orderId: secondOrder.id, transactionHash: `0x${"f".repeat(64)}` });
  const refused = await api(apiRequest(`/v1/merchant/orders/${secondOrder.id}/cancel`, {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).error, "order_payment_already_submitted");
});

test("merchant browser session uses a signed HttpOnly cookie and blocks cross-site mutations", async () => {
  const store = createMemoryStore();
  let now = Date.now();
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret, now: () => now });
  const login = await api(apiRequest("/v1/merchant/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { apiKey: merchantKey },
  }));
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Strict/);
  const cookie = setCookie.split(";", 1)[0];

  const session = await api(apiRequest("/v1/merchant/session", { headers: { cookie } }));
  assert.equal(session.status, 200);
  assert.equal((await session.json()).merchant.id, "merchant-test");

  const crossSite = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { cookie, origin: "https://attacker.example", "content-type": "application/json", "idempotency-key": "cross-site-cookie-blocked" },
    body: { amountAtomic: "1000000" },
  }));
  assert.equal(crossSite.status, 403);
  assert.equal((await crossSite.json()).error, "cross_site_session_request");

  const created = await api(apiRequest("/v1/merchant/orders", {
    method: "POST",
    headers: { cookie, origin: "https://api.example", "content-type": "application/json", "idempotency-key": "same-origin-cookie-ok-001" },
    body: { amountAtomic: "1000000" },
  }));
  assert.equal(created.status, 201);

  const secondLogin = await api(apiRequest("/v1/merchant/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { apiKey: merchantKey },
  }));
  const secondCookie = secondLogin.headers.get("set-cookie").split(";", 1)[0];
  const logout = await api(apiRequest("/v1/merchant/session", { method: "DELETE", headers: { cookie, origin: "https://api.example" } }));
  assert.equal(logout.status, 200);
  assert.equal((await api(apiRequest("/v1/merchant/session", { headers: { cookie } }))).status, 401, "logout revokes the server-side session immediately");
  assert.equal((await api(apiRequest("/v1/merchant/session", { headers: { cookie: secondCookie } }))).status, 200, "another session remains active until explicit revoke-all");

  const revokeAll = await api(apiRequest("/v1/merchant/sessions/revoke-all", {
    method: "POST",
    headers: { cookie: secondCookie, origin: "https://api.example" },
  }));
  assert.equal(revokeAll.status, 200);
  assert.equal((await revokeAll.json()).revokedSessions, 1);
  assert.equal((await api(apiRequest("/v1/merchant/session", { headers: { cookie: secondCookie } }))).status, 401);

  now += 60 * 60 * 1000 + 1;
  const expired = await api(apiRequest("/v1/merchant/session", { headers: { cookie } }));
  assert.equal(expired.status, 401);
});

test("merchant security audit is owner-only, bounded, and returns metadata only", async () => {
  const store = createMemoryStore();
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const login = await api(apiRequest("/v1/merchant/session", { method: "POST", headers: { "content-type": "application/json" }, body: { apiKey: merchantKey } }));
  const cookie = login.headers.get("set-cookie").split(";", 1)[0];
  const response = await api(apiRequest("/v1/merchant/security/audit?limit=1", { headers: { cookie } }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 2);
  assert.equal(body.events.length, 1);
  assert.deepEqual(Object.keys(body.events[0]).sort(), ["action", "category", "createdAt", "id", "keyId", "label", "role"]);
  assert.equal((await api(apiRequest("/v1/merchant/security/audit?limit=101", { headers: { cookie } }))).status, 400);
  assert.equal((await api(apiRequest("/v1/merchant/security/audit"))).status, 401);

  const viewerStore = createMemoryStore();
  viewerStore.findMerchantByApiKeyHash = async () => ({ ...viewerStore.merchant, accessRole: "viewer" });
  const viewerApi = createMerchantApi({ store: viewerStore, rpcUrl: "https://rpc.example", customerTokenSecret });
  const viewerLogin = await viewerApi(apiRequest("/v1/merchant/session", { method: "POST", headers: { "content-type": "application/json" }, body: { apiKey: merchantKey } }));
  const viewerCookie = viewerLogin.headers.get("set-cookie").split(";", 1)[0];
  const forbidden = await viewerApi(apiRequest("/v1/merchant/security/audit", { headers: { cookie: viewerCookie } }));
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).error, "merchant_insufficient_role");
});

test("owner can issue one-time staff keys, list metadata, and revoke a key with its sessions", async () => {
  const store = createMemoryStore();
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const ownerLogin = await api(apiRequest("/v1/merchant/session", { method: "POST", headers: { "content-type": "application/json" }, body: { apiKey: merchantKey } }));
  const ownerCookie = ownerLogin.headers.get("set-cookie").split(";", 1)[0];
  const created = await api(apiRequest("/v1/merchant/access-keys", {
    method: "POST", headers: { cookie: ownerCookie, origin: "https://api.example", "content-type": "application/json" }, body: { label: "Caja 1", role: "viewer" },
  }));
  assert.equal(created.status, 201);
  assert.match(created.headers.get("cache-control"), /no-store/);
  const keyBody = await created.json();
  assert.match(keyBody.apiKey, /^ajop_[A-Za-z0-9_-]{43}$/);
  assert.equal(keyBody.accessKey.role, "viewer");
  assert.equal(store.merchantAccessKeys.get(keyBody.accessKey.id).apiKeyHash, createHash("sha256").update(keyBody.apiKey).digest("hex"));
  assert.notEqual(store.merchantAccessKeys.get(keyBody.accessKey.id).apiKeyHash, keyBody.apiKey);

  const list = await api(apiRequest("/v1/merchant/access-keys", { headers: { cookie: ownerCookie } }));
  assert.equal(list.status, 200);
  const listed = await list.json();
  assert.equal(listed.total, 1);
  assert.equal(listed.accessKeys[0].label, "Caja 1");
  assert.equal("apiKey" in listed.accessKeys[0], false);
  assert.equal("apiKeyHash" in listed.accessKeys[0], false);

  const staffLogin = await api(apiRequest("/v1/merchant/session", { method: "POST", headers: { "content-type": "application/json" }, body: { apiKey: keyBody.apiKey } }));
  assert.equal(staffLogin.status, 200);
  const staffCookie = staffLogin.headers.get("set-cookie").split(";", 1)[0];
  const denied = await api(apiRequest("/v1/merchant/access-keys", { headers: { cookie: staffCookie } }));
  assert.equal(denied.status, 403);
  const deniedCreate = await api(apiRequest("/v1/merchant/access-keys", { method: "POST", headers: { cookie: staffCookie, origin: "https://api.example", "content-type": "application/json" }, body: { label: "No", role: "viewer" } }));
  assert.equal(deniedCreate.status, 403);

  const revoke = await api(apiRequest(`/v1/merchant/access-keys/${keyBody.accessKey.id}`, { method: "DELETE", headers: { cookie: ownerCookie, origin: "https://api.example" } }));
  assert.equal(revoke.status, 200);
  assert.equal((await revoke.json()).revokedSessions, 1);
  assert.equal((await api(apiRequest("/v1/merchant/session", { headers: { cookie: staffCookie } }))).status, 401);
  const secondLogin = await api(apiRequest("/v1/merchant/session", { method: "POST", headers: { "content-type": "application/json" }, body: { apiKey: keyBody.apiKey } }));
  assert.equal(secondLogin.status, 401);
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
  const paymentOutcomes = [];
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
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret, fetchImpl, minConfirmations: 2, onPaymentVerification: (event) => paymentOutcomes.push(event) });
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
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  const unauthorizedGrant = await api(apiRequest(`/v1/merchant/orders/${order.id}/fulfillment-grant`, {
    method: "POST",
    headers: { authorization: `Bearer ${"z".repeat(43)}` },
  }));
  assert.equal(unauthorizedGrant.status, 401);
  const safeReadDoesNotCreateGrant = await api(apiRequest(`/v1/merchant/orders/${order.id}/fulfillment-grant`, {
    method: "GET",
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(safeReadDoesNotCreateGrant.status, 405);
  assert.equal((await safeReadDoesNotCreateGrant.json()).error, "method_not_allowed");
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
  assert.equal((await store.getOrder(order.id)).payer, payer, "the observed payer is persisted for refund instructions");

  const replay = await paymentRequest();
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).error, "order_confirmed");
  assert.equal(store.getConfirmationClaimCount(), 1);
  assert.equal((await store.getOrder(order.id)).transactionHash, txHash);
  assert.deepEqual(paymentOutcomes, [
    { chainId: 421614, outcome: "pending" },
    { chainId: 421614, outcome: "confirmed" },
  ]);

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

test("merchant access roles restrict viewer mutations while preserving read access", async () => {
  const store = createMemoryStore();
  store.merchant.accessRole = "viewer";
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const read = await api(new Request("https://api.example/v1/merchant/orders", {
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(read.status, 200);
  const write = await api(new Request("https://api.example/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "idempotency-key": "viewer-cannot-create-01" },
    body: JSON.stringify({ amountAtomic: "10" }),
  }));
  assert.equal(write.status, 403);
  assert.equal((await write.json()).error, "merchant_insufficient_role");
  const revoke = await api(new Request("https://api.example/v1/merchant/sessions/revoke-all", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}` },
  }));
  assert.equal(revoke.status, 403);
});

test("merchant browser session preserves the role of the API key used to sign in", async () => {
  const store = createMemoryStore();
  store.merchant.accessRole = "viewer";
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const login = await api(new Request("https://api.example/v1/merchant/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ apiKey: merchantKey }),
  }));
  assert.equal(login.status, 200);
  assert.equal((await login.json()).merchant.accessRole, "viewer");
  const cookie = login.headers.get("set-cookie").split(";", 1)[0];
  const write = await api(new Request("https://api.example/v1/merchant/orders", {
    method: "POST",
    headers: { cookie, origin: "https://api.example", "content-type": "application/json", "idempotency-key": "viewer-session-cannot-write" },
    body: JSON.stringify({ amountAtomic: "10" }),
  }));
  assert.equal(write.status, 403);
  assert.equal((await write.json()).error, "merchant_insufficient_role");
});

test("merchant operator role can create orders but cannot mutate refunds", async () => {
  const store = createMemoryStore();
  store.merchant.accessRole = "operator";
  const api = createMerchantApi({ store, rpcUrl: "https://rpc.example", customerTokenSecret });
  const created = await api(new Request("https://api.example/v1/merchant/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}`, "idempotency-key": "operator-can-create-001", "content-type": "application/json" },
    body: JSON.stringify({ amountAtomic: "10" }),
  }));
  assert.equal(created.status, 201);
  const order = await created.json();
  const refund = await api(new Request(`https://api.example/v1/merchant/orders/${order.id}/refunds`, {
    method: "POST",
    headers: { authorization: `Bearer ${merchantKey}` },
    body: JSON.stringify({ amountAtomic: "1" }),
  }));
  assert.equal(refund.status, 403);
});

test("router orders persist their method and expose payment only after verified registration", async () => {
  const { encodeFunctionResult } = await import("viem");
  const { ROUTER_ABI, BASE_USDC } = await import("./base-invoice-router.js");
  const store=createMemoryStore(8453);
  store.merchant.tokenAddress=BASE_USDC;
  const router="0x"+"33".repeat(20), payer="0x"+"44".repeat(20), runtime="0x6001";
  const runtimeSha256=createHash("sha256").update(Buffer.from("6001","hex")).digest("hex");
  let state="missing", registeredExpiry;
  const fetchImpl=async (_url,options)=>{
    const {method,params}=JSON.parse(options.body);
    let result;
    if(method==="eth_chainId")result="0x2105";
    else if(method==="eth_getBlockByNumber")result={number:"0x10",hash:"0x"+"55".repeat(32)};
    else if(method==="eth_getCode")result=runtime;
    else if(method==="eth_call"){
      const selector=params[0].data.slice(0,10);
      const [functionName,value]=selector==="0x61d027b3"?["treasury",recipient]:
        selector==="0x5c975abb"?["paused",false]:
        ["invoices",[payer,10000n,registeredExpiry||1n,state==="missing"?0:1]];
      result=encodeFunctionResult({abi:ROUTER_ABI,functionName,result:value});
    } else throw Error("unexpected RPC");
    return Response.json({jsonrpc:"2.0",id:1,result});
  };
  const api=createMerchantApi({store,customerTokenSecret,paymentMode:"production",paymentsPaused:false,
    networkRegistry:EVM_PRODUCTION_NETWORKS,rpcUrls:{8453:["https://one.example","https://two.example"]},
    routerConfig:{address:router,runtimeSha256},fetchImpl});
  const create=()=>api(apiRequest("/v1/merchant/orders",{method:"POST",
    headers:{authorization:`Bearer ${merchantKey}`,"content-type":"application/json","idempotency-key":"router-test-order-0001"},
    body:{amountAtomic:"10000",expectedPayer:payer,paymentMethod:"base-invoice-router"}}));
  const response=await create(); assert.equal(response.status,201);
  const order=await response.json(); assert.equal(order.paymentMethod,"base-invoice-router");
  assert.ok(order.routerInstructions.create.data);
  const get=()=>api(apiRequest(`/v1/public/orders/${order.id}`,{headers:{authorization:`Bearer ${order.customerToken}`}}));
  const pending=await (await get()).json(); assert.equal(pending.routerState,"awaiting_registration");
  assert.equal(pending.routerPayment,undefined);
  registeredExpiry=BigInt(Math.floor(Date.parse(order.expiresAt)/1000));state="ready";
  const ready=await (await get()).json();assert.equal(ready.routerState,"ready");
  assert.equal(ready.routerPayment.pay.to,router);
  assert.equal((await create()).status,200);
});
