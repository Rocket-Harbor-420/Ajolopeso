import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { verifyAjopPayment } from "../sdk/merchant-verifier.js";
import { verifyOfflinePaymentIntent } from "../sdk/offline-intent-verifier.js";

const CHAIN_ID = 421614;
const UINT256_MAX = (1n << 256n) - 1n;
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TX_HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,128}$/;
const MAX_JSON_BYTES = 16 * 1024;

function apiError(status, code) {
  const error = new Error(code);
  error.status = status;
  error.code = code;
  return error;
}

function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function normalizeAddress(value, label) {
  if (typeof value !== "string" || !ADDRESS.test(value)) throw apiError(400, `invalid_${label}`);
  return value.toLowerCase();
}

function bearerToken(request) {
  const value = request.headers.get("authorization") || "";
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(value);
  if (!match) throw apiError(401, "missing_or_invalid_bearer_token");
  return match[1];
}

async function readJson(request) {
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw apiError(415, "application_json_required");
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES) throw apiError(413, "request_body_too_large");

  const reader = request.body?.getReader();
  if (!reader) throw apiError(400, "invalid_json_body");
  const chunks = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > MAX_JSON_BYTES) {
        await reader.cancel();
        throw apiError(413, "request_body_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const value = JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error();
    return value;
  } catch {
    throw apiError(400, "invalid_json_body");
  }
}

function jsonResponse(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function corsForOrigin(origin, allowedOrigins, { preflight = false } = {}) {
  if (!origin) return {};
  if (!Array.isArray(allowedOrigins) || !allowedOrigins.includes(origin)) throw apiError(403, "origin_not_allowed");
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": preflight ? "GET, POST, OPTIONS" : "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    "access-control-max-age": "600",
    vary: "Origin",
  };
}

function publicOrder(order) {
  return {
    id: order.id,
    status: order.status,
    chainId: order.chainId,
    tokenAddress: order.tokenAddress,
    recipient: order.recipient,
    amountAtomic: order.amountAtomic,
    orderNonce: order.orderNonce,
    orderHash: order.orderHash,
    expectedPayer: order.expectedPayer,
    expiresAt: order.expiresAt,
    transactionHash: order.transactionHash,
    confirmedBlock: order.confirmedBlock,
  };
}

function paymentSummary(result) {
  return {
    state: result.state,
    orderId: result.orderId,
    transactionHash: result.transactionHash,
    confirmations: result.confirmations,
    requiredConfirmations: result.requiredConfirmations,
    blockNumber: result.blockNumber,
  };
}

/**
 * Create the merchant API handler. `store` must implement the methods in
 * postgres-store.js. API keys stay on the merchant's server. The customer gets
 * a per-order bearer capability and never receives a merchant API key.
 */
export function createMerchantApi({
  store,
  rpcUrl,
  customerTokenSecret,
  minConfirmations = 2,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  logger = () => {},
}) {
  if (!store) throw new TypeError("A durable merchant store is required.");
  if (typeof rpcUrl !== "string" || !/^https:\/\//i.test(rpcUrl)) throw new TypeError("An HTTPS Arbitrum Sepolia RPC URL is required.");
  if (typeof customerTokenSecret !== "string" || Buffer.byteLength(customerTokenSecret, "utf8") < 32) {
    throw new TypeError("A persistent customer token HMAC secret of at least 32 bytes is required.");
  }
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1) throw new TypeError("minConfirmations must be positive.");

  return async function handle(request) {
    const requestId = randomUUID();
    let corsHeaders = {};
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const method = request.method.toUpperCase();

      if (path === "/healthz" && method === "GET") return jsonResponse({ ok: true });

      const publicMatch = /^\/v1\/public\/orders\/([0-9a-f-]{36})(?:\/(transactions|offline-intents))?$/.exec(path);
      if (method === "OPTIONS" && publicMatch) {
        const orderId = publicMatch[1];
        if (!ORDER_ID.test(orderId)) throw apiError(404, "order_not_found");
        const order = await store.getOrderForCors(orderId);
        if (!order) throw apiError(404, "order_not_found");
        corsHeaders = corsForOrigin(request.headers.get("origin"), order.allowedOrigins, { preflight: true });
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      if (path === "/v1/merchant/orders" && method === "POST") {
        const apiKey = bearerToken(request);
        const merchant = await store.findMerchantByApiKeyHash(sha256(apiKey));
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if (merchant.chainId !== CHAIN_ID) throw apiError(503, "merchant_chain_not_supported");

        const idempotencyKey = request.headers.get("idempotency-key") || "";
        if (!IDEMPOTENCY_KEY.test(idempotencyKey)) throw apiError(400, "valid_idempotency_key_required");
        const body = await readJson(request);
        if (typeof body.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(body.amountAtomic)) {
          throw apiError(400, "amount_atomic_must_be_positive_decimal");
        }
        const amount = BigInt(body.amountAtomic);
        if (amount <= 0n || amount > UINT256_MAX) throw apiError(400, "amount_atomic_out_of_range");
        const expectedPayer = body.expectedPayer == null ? null : normalizeAddress(body.expectedPayer, "expected_payer");
        const ttlSeconds = body.ttlSeconds === undefined ? 900 : body.ttlSeconds;
        if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 86400) {
          throw apiError(400, "ttl_seconds_must_be_between_60_and_86400");
        }

        const createdAt = now();
        const expiresAt = new Date(createdAt + ttlSeconds * 1000).toISOString();
        const id = randomUUID();
        const orderNonce = BigInt(`0x${randomBytes(32).toString("hex")}`).toString();
        const tokenAddress = normalizeAddress(merchant.tokenAddress, "merchant_token_address");
        const recipient = normalizeAddress(merchant.recipient, "merchant_recipient");
        const canonical = JSON.stringify({
          merchantId: merchant.id,
          id,
          chainId: CHAIN_ID,
          tokenAddress,
          recipient,
          amountAtomic: amount.toString(),
          orderNonce,
          expectedPayer,
          expiresAt,
        });
        const orderHash = `0x${sha256(canonical)}`;
        const publicToken = createHmac("sha256", customerTokenSecret)
          .update(`ajolopeso-public-order-v1\n${merchant.id}\n${idempotencyKey}`)
          .digest("base64url");
        const customerTokenHash = sha256(publicToken);
        const requestDigest = sha256(JSON.stringify({
          amountAtomic: amount.toString(),
          expectedPayer,
          ttlSeconds,
          chainId: CHAIN_ID,
          tokenAddress,
          recipient,
        }));

        const { order, replayed } = await store.createOrGetOrder({
          id,
          merchantId: merchant.id,
          chainId: CHAIN_ID,
          tokenAddress,
          recipient,
          amountAtomic: amount.toString(),
          orderNonce,
          orderHash,
          expectedPayer,
          customerTokenHash,
          idempotencyKey,
          requestDigest,
          expiresAt,
        });
        if (order.requestDigest !== requestDigest) throw apiError(409, "idempotency_key_reused_with_different_order");
        if (order.customerTokenHash !== customerTokenHash) throw apiError(409, "idempotency_replay_after_merchant_key_rotation");

        return jsonResponse({
          ...publicOrder(order),
          customerToken: publicToken,
          replayed,
        }, replayed ? 200 : 201);
      }

      const fulfillmentMatch = /^\/v1\/merchant\/orders\/([0-9a-f-]{36})\/fulfillment-grant$/.exec(path);
      if (fulfillmentMatch && method === "GET") {
        const orderId = fulfillmentMatch[1];
        if (!ORDER_ID.test(orderId)) throw apiError(404, "order_not_found");
        const apiKey = bearerToken(request);
        const merchant = await store.findMerchantByApiKeyHash(sha256(apiKey));
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if (merchant.chainId !== CHAIN_ID) throw apiError(503, "merchant_chain_not_supported");
        const result = await store.createOrGetFulfillmentGrant({
          id: randomUUID(),
          merchantId: merchant.id,
          orderId,
        });
        if (!result.grant) {
          if (result.reason === "order_not_found") throw apiError(404, "order_not_found");
          if (result.reason === "order_not_confirmed") throw apiError(409, "order_not_confirmed");
          if (result.reason === "fulfillment_transaction_already_used") throw apiError(409, "fulfillment_transaction_already_used");
          if (result.reason === "fulfillment_grant_conflict") throw apiError(409, "fulfillment_grant_conflict");
          throw apiError(409, "fulfillment_grant_unavailable");
        }
        return jsonResponse({
          id: result.grant.id,
          merchantId: result.grant.merchantId,
          orderId: result.grant.orderId,
          transactionHash: result.grant.transactionHash,
          status: "confirmed",
          createdAt: result.grant.createdAt,
          replayed: result.replayed,
        }, result.replayed ? 200 : 201);
      }

      if (publicMatch && method !== "OPTIONS") {
        const [, rawOrderId, action] = publicMatch;
        if (!ORDER_ID.test(rawOrderId)) throw apiError(404, "order_not_found");
        const customerToken = bearerToken(request);
        let order = await store.getPublicOrder(rawOrderId, sha256(customerToken));
        if (!order) throw apiError(404, "order_not_found");
        corsHeaders = corsForOrigin(request.headers.get("origin"), order.allowedOrigins);

        if (order.status === "pending" && Date.parse(order.expiresAt) <= now()) {
          await store.expireOrder(order.id);
          order = await store.getPublicOrder(rawOrderId, sha256(customerToken));
        }

        if (!action && method === "GET") return jsonResponse(publicOrder(order), 200, corsHeaders);
        if (order.status !== "pending") throw apiError(409, `order_${order.status}`);

        if (action === "transactions" && method === "POST") {
          const body = await readJson(request);
          if (typeof body.transactionHash !== "string" || !TX_HASH.test(body.transactionHash)) {
            throw apiError(400, "invalid_transaction_hash");
          }
          const txHash = body.transactionHash.toLowerCase();
          if (order.submittedTransactionHash && order.submittedTransactionHash !== txHash) {
            throw apiError(409, "a_different_transaction_is_already_pending_for_this_order");
          }

          let result;
          try {
            result = await verifyAjopPayment({
              rpcUrl,
              orderId: order.id,
              transactionHash: txHash,
              loadOrder: (id) => store.getOrder(id),
              claimTxHash: (claim) => store.claimTransactionAndConfirm(claim),
              minConfirmations,
              fetchImpl,
            });
          } catch (error) {
            const message = String(error?.message || "");
            if (/RPC request failed|RPC .* failed|RPC .* returned|fetch failed/i.test(message)) {
              throw apiError(503, "chain_verification_temporarily_unavailable");
            }
            if (error?.code === "transaction_already_claimed") throw apiError(409, error.code);
            throw apiError(422, "transaction_does_not_match_order");
          }

          if (result.state === "pending") {
            const recorded = await store.recordPendingTransaction({ orderId: order.id, transactionHash: txHash });
            if (!recorded) throw apiError(409, "transaction_already_claimed_or_order_changed");
          }
          return jsonResponse(paymentSummary(result), result.state === "confirmed" ? 200 : 202, corsHeaders);
        }

        if (action === "offline-intents" && method === "POST") {
          const body = await readJson(request);
          if (typeof body.payload !== "string" || body.payload.length > 12000) throw apiError(400, "invalid_intent_payload");
          let result;
          try {
            result = await verifyOfflinePaymentIntent({
              payload: body.payload,
              orderId: order.id,
              loadOrder: async (id) => {
                const trusted = await store.getOrder(id);
                return trusted && {
                  ...trusted,
                  expiresAt: Math.floor(Date.parse(trusted.expiresAt) / 1000),
                };
              },
              claimIntentNonce: (claim) => store.claimOfflineIntentNonce(claim),
              now: Math.floor(now() / 1000),
            });
          } catch {
            throw apiError(422, "offline_intent_not_valid_for_order");
          }
          return jsonResponse({
            state: "pending",
            signatureVerified: true,
            paymentSettled: false,
            orderId: result.orderId,
            expiresAt: result.expiresAt,
          }, 202, corsHeaders);
        }
      }

      return jsonResponse({ error: "not_found", requestId }, 404, corsHeaders);
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      const code = typeof error?.code === "string" ? error.code : "internal_error";
      try { logger({ requestId, status, code }); } catch {}
      return jsonResponse({ error: code, requestId }, status, corsHeaders);
    }
  };
}

export { CHAIN_ID };
