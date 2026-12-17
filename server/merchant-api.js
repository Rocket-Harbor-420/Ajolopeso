import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { verifyAjopPayment } from "../sdk/merchant-verifier.js";
import { buildRouterInvoiceCalls, inspectRouterInvoice, verifyBaseRouterPayment } from "./base-invoice-router.js";
import { verifyMerchantRefund } from "./refund-verifier.js";
import { verifyOfflinePaymentIntent } from "../sdk/offline-intent-verifier.js";
import { EVM_TESTNETS } from "../sdk/evm-testnets.js";
import { getEvmPaymentNetwork, isTokenAllowedForNetwork } from "../sdk/evm-payment-networks.js";

const CHAIN_ID = 421614;
const UINT256_MAX = (1n << 256n) - 1n;
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TX_HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,128}$/;
const MAX_JSON_BYTES = 16 * 1024;
const ORDER_STATUSES = new Set(["pending", "confirmed", "expired", "cancelled"]);
const MERCHANT_SESSION_COOKIE = "__Host-ajop-merchant-session";
const MERCHANT_SESSION_TTL_MS = 60 * 60 * 1000;

function apiError(status, code) {
  const error = new Error(code);
  error.status = status;
  error.code = code;
  return error;
}

function merchantRateLimitScope(request) {
  const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  if (path === "/v1/merchant/orders" && method === "POST") return "orders_create";
  if (path === "/v1/merchant/orders/export.csv" && method === "GET") return "orders_export";
  if (path === "/v1/merchant/orders" && ["GET", "HEAD"].includes(method)) return "orders_read";
  return "merchant_general";
}

function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function normalizeAddress(value, label) {
  if (typeof value !== "string" || !ADDRESS.test(value)) throw apiError(400, `invalid_${label}`);
  return value.toLowerCase();
}

function parseOrderFilters(searchParams) {
  const status = searchParams.get("status") || null;
  if (status && !ORDER_STATUSES.has(status)) throw apiError(400, "invalid_order_status_filter");

  const orderId = searchParams.get("orderId") || null;
  if (orderId && !ORDER_ID.test(orderId)) throw apiError(400, "invalid_order_id_filter");

  const parseTimestamp = (value, label) => {
    if (!value) return null;
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
      throw apiError(400, `invalid_${label}_filter`);
    }
    const datePart = /^(\d{4})-(\d\d)-(\d\d)T/.exec(value);
    const calendarDate = new Date(Date.UTC(Number(datePart[1]), Number(datePart[2]) - 1, Number(datePart[3])));
    if (calendarDate.getUTCFullYear() !== Number(datePart[1]) || calendarDate.getUTCMonth() + 1 !== Number(datePart[2]) || calendarDate.getUTCDate() !== Number(datePart[3])) {
      throw apiError(400, `invalid_${label}_filter`);
    }
    return new Date(parsed).toISOString();
  };
  const from = parseTimestamp(searchParams.get("from"), "from_timestamp");
  const to = parseTimestamp(searchParams.get("to"), "to_timestamp");
  if (from && to && Date.parse(from) >= Date.parse(to)) throw apiError(400, "invalid_order_date_range");
  return { status, orderId: orderId?.toLowerCase() || null, from, to };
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

function tokenMetadata(network, tokenAddress, merchant = {}) {
  const token = Object.values(network?.tokens || {}).find((entry) => entry.address.toLowerCase() === String(tokenAddress).toLowerCase());
  return {
    symbol: token?.symbol || merchant.tokenSymbol || null,
    decimals: token?.decimals ?? merchant.tokenDecimals ?? null,
  };
}

function publicOrder(order, network) {
  const token = tokenMetadata(network, order.tokenAddress, order);
  return {
    id: order.id,
    status: order.status,
    chainId: order.chainId,
    networkName: network?.name || null,
    environment: network?.environment || "testnet",
    tokenAddress: order.tokenAddress,
    tokenSymbol: token.symbol,
    tokenDecimals: token.decimals,
    recipient: order.recipient,
    amountAtomic: order.amountAtomic,
    orderNonce: order.orderNonce,
    orderHash: order.orderHash,
    expectedPayer: order.expectedPayer,
    ...(order.paymentMethod === "base-invoice-router" ? { paymentMethod: order.paymentMethod, routerAddress: order.routerAddress } : {}),
    expiresAt: order.expiresAt,
    createdAt: order.createdAt || null,
    transactionHash: order.transactionHash,
    submittedTransactionHash: order.submittedTransactionHash || null,
    confirmedBlock: order.confirmedBlock,
  };
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function isoDate(value) {
  return value == null ? null : new Date(value).toISOString();
}

function merchantOrdersCsv(orders) {
  const columns = ["id", "createdAt", "status", "chainId", "networkName", "tokenSymbol", "tokenAddress", "recipient", "amountAtomic", "expectedPayer", "payerAddress", "expiresAt", "transactionHash", "submittedTransactionHash", "confirmedBlock"];
  const rows = orders.map((order) => columns.map((column) => csvCell(order[column])).join(","));
  return [columns.join(","), ...rows].join("\r\n");
}

function paymentSummary(result) {
  return {
    state: result.state,
    orderId: result.orderId,
    transactionHash: result.transactionHash,
    confirmations: result.confirmations,
    requiredConfirmations: result.requiredConfirmations,
    finalityStatus: result.finalityStatus || null,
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
  rpcUrls,
  customerTokenSecret,
  minConfirmations = 2,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  logger = () => {},
  onPaymentVerification = () => {},
  networkRegistry = EVM_TESTNETS,
  paymentMode = "testnet",
  paymentsPaused = paymentMode === "production",
  operationsBearerToken = null,
  merchantRateLimits = {},
  routerConfig = null,
}) {
  if (!store) throw new TypeError("A durable merchant store is required.");
  if (routerConfig && (paymentMode !== "production" || !/^0x[0-9a-f]{40}$/i.test(routerConfig.address || "") ||
      /^0x0{40}$/i.test(routerConfig.address) || !/^[0-9a-f]{64}$/.test(routerConfig.runtimeSha256 || ""))) {
    throw new TypeError("A production router address and pinned runtime SHA-256 are required.");
  }
  const configuredRpcUrls = {};
  const rateLimitDefaults = {
    merchant_general: { limit: 60, windowSeconds: 60 },
    orders_create: { limit: 30, windowSeconds: 60 },
    orders_export: { limit: 10, windowSeconds: 60 },
    orders_read: { limit: 120, windowSeconds: 60 },
    ...merchantRateLimits,
  };
  for (const [rawChainId, configuredUrl] of Object.entries(rpcUrls || {})) {
    const chainId = Number(rawChainId);
    if (!Number.isSafeInteger(chainId) || !networkRegistry[chainId]) {
      throw new TypeError(`RPC configured for unsupported or disabled EVM payment chain ID ${rawChainId}.`);
    }
    const endpoints = Array.isArray(configuredUrl) ? configuredUrl : [configuredUrl];
    if (endpoints.length === 0 || endpoints.some((url) => typeof url !== "string" || !/^https:\/\//i.test(url))) {
      throw new TypeError(`One or more HTTPS RPC URLs are required for payment chain ID ${chainId}.`);
    }
    configuredRpcUrls[chainId] = endpoints;
  }
  if (rpcUrl !== undefined) configuredRpcUrls[CHAIN_ID] = [rpcUrl];
  if (rpcUrl !== undefined && (typeof rpcUrl !== "string" || !/^https:\/\//i.test(rpcUrl))) {
    throw new TypeError("An HTTPS Arbitrum Sepolia RPC URL is required.");
  }
  if (Object.keys(configuredRpcUrls).length === 0) throw new TypeError("Configure at least one allowlisted EVM testnet RPC URL.");
  if (operationsBearerToken !== null && (typeof operationsBearerToken !== "string" || Buffer.byteLength(operationsBearerToken, "utf8") < 32)) {
    throw new TypeError("OPERATIONS_BEARER_TOKEN must be at least 32 bytes when configured.");
  }
  let runtimePaymentsPaused = Boolean(paymentsPaused);
  async function paymentIntakePaused() {
    if (typeof store.getPaymentIntakePaused !== "function") {
      if (paymentMode === "production") throw apiError(503, "payment_intake_control_unavailable");
      return runtimePaymentsPaused;
    }
    try {
      runtimePaymentsPaused = await store.getPaymentIntakePaused({ defaultPaused: runtimePaymentsPaused });
      return runtimePaymentsPaused;
    } catch {
      throw apiError(503, "payment_intake_control_unavailable");
    }
  }
  function authenticateOperations(request) {
    if (!operationsBearerToken) throw apiError(404, "not_found");
    const supplied = bearerToken(request);
    const expectedHash = Buffer.from(sha256(operationsBearerToken), "hex");
    const suppliedHash = Buffer.from(sha256(supplied), "hex");
    if (!timingSafeEqual(expectedHash, suppliedHash)) throw apiError(401, "invalid_operations_credentials");
  }
  const rpcUrlFor = (chainId) => configuredRpcUrls[Number(chainId)];
  const networkFor = (chainId) => {
    try { return getEvmPaymentNetwork(chainId, networkRegistry); } catch { throw apiError(503, "merchant_chain_not_supported"); }
  };
  async function createMerchantSession(merchant) {
    if (typeof store.createMerchantSession !== "function") throw apiError(501, "merchant_session_storage_unavailable");
    const sessionId = randomUUID();
    const expiresAt = now() + MERCHANT_SESSION_TTL_MS;
    await store.createMerchantSession({
      id: sessionId,
      merchantId: merchant.id,
      accessRole: merchant.accessRole || "owner",
      accessKeyId: merchant.accessKeyId || null,
      expiresAt: new Date(expiresAt).toISOString(),
    });
    const payload = Buffer.from(JSON.stringify({ sessionId, merchantId: merchant.id, expiresAt }), "utf8").toString("base64url");
    const signature = createHmac("sha256", customerTokenSecret).update(`merchant-session-v1.${payload}`).digest("base64url");
    return `${payload}.${signature}`;
  }
  async function authenticateMerchant(request) {
    async function enforceRateLimit(merchant) {
      if (!merchant) return merchant;
      const scope = merchantRateLimitScope(request);
      const policy = rateLimitDefaults[scope] || rateLimitDefaults.merchant_general;
      if (typeof store.consumeMerchantRateLimit !== "function") throw apiError(503, "merchant_rate_limit_unavailable");
      let result;
      try {
        result = await store.consumeMerchantRateLimit({
          merchantId: merchant.id,
          scope,
          limit: policy.limit,
          windowSeconds: policy.windowSeconds,
          now: now(),
        });
      } catch {
        throw apiError(503, "merchant_rate_limit_unavailable");
      }
      if (!result?.allowed) {
        const error = apiError(429, "merchant_rate_limit_exceeded");
        error.retryAfter = Math.max(1, Number(result?.retryAfterSeconds) || policy.windowSeconds);
        throw error;
      }
      return merchant;
    }
    const authorization = request.headers.get("authorization");
    if (authorization) {
      const apiKey = bearerToken(request);
      const merchant = await store.findMerchantByApiKeyHash(sha256(apiKey));
      if (merchant) enforceMerchantRole(merchant, request);
      return enforceRateLimit(merchant);
    }
    const cookieHeader = request.headers.get("cookie") || "";
    const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${MERCHANT_SESSION_COOKIE}=`));
    if (!cookie) return null;
    const value = cookie.slice(MERCHANT_SESSION_COOKIE.length + 1);
    const [payload, suppliedSignature, extra] = value.split(".");
    if (!payload || !suppliedSignature || extra !== undefined) return null;
    const expectedSignature = createHmac("sha256", customerTokenSecret).update(`merchant-session-v1.${payload}`).digest("base64url");
    const suppliedBytes = Buffer.from(suppliedSignature);
    const expectedBytes = Buffer.from(expectedSignature);
    if (suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) return null;
    let session;
    try { session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return null; }
    if (typeof session?.merchantId !== "string" || !Number.isSafeInteger(session.expiresAt) || session.expiresAt <= now()) return null;
    const method = request.method.toUpperCase();
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const origin = request.headers.get("origin");
      if (!origin || origin !== new URL(request.url).origin) throw apiError(403, "cross_site_session_request");
    }
    if (typeof store.findActiveMerchantSession !== "function") return null;
    const merchant = await store.findActiveMerchantSession({ id: session.sessionId, merchantId: session.merchantId, now: now() });
    if (merchant) enforceMerchantRole(merchant, request);
    return enforceRateLimit(merchant);
  }

  function enforceMerchantRole(merchant, request) {
    const role = merchant.accessRole || "owner";
    const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    const method = request.method.toUpperCase();
    if (/^\/v1\/merchant\/orders\/[0-9a-f-]{36}\/fulfillment-grant$/.test(path)) {
      if (!["owner", "operator"].includes(role)) throw apiError(403, "merchant_insufficient_role");
      return;
    }
    if (method === "GET" || method === "HEAD" || method === "OPTIONS" || (path === "/v1/merchant/session" && method === "DELETE")) return;
    let allowed;
    if (path === "/v1/merchant/sessions/revoke-all") allowed = ["owner"];
    else if (/^\/v1\/merchant\/webhooks\/[0-9a-f-]{36}$/.test(path) && method === "DELETE") allowed = ["owner"];
    else if (/^\/v1\/merchant\/webhooks\/[0-9a-f-]{36}\/deliveries\/[0-9a-f-]{36}\/retry$/.test(path)) allowed = ["owner", "operator"];
    else if ((path === "/v1/merchant/orders" && method === "POST") || (/^\/v1\/merchant\/orders\/[0-9a-f-]{36}\/cancel$/.test(path))) allowed = ["owner", "operator"];
    else if ((/^\/v1\/merchant\/orders\/[0-9a-f-]{36}\/refunds$/.test(path) && method === "POST") || /^\/v1\/merchant\/refunds\/[0-9a-f-]{36}(?:\/transactions)?$/.test(path)) allowed = ["owner", "finance"];
    else allowed = ["owner"];
    if (!allowed.includes(role)) throw apiError(403, "merchant_insufficient_role");
  }
  if (typeof customerTokenSecret !== "string" || Buffer.byteLength(customerTokenSecret, "utf8") < 32) {
    throw new TypeError("A persistent customer token HMAC secret of at least 32 bytes is required.");
  }
  if (!Number.isInteger(minConfirmations) || minConfirmations < 1) throw new TypeError("minConfirmations must be positive.");
  if (typeof onPaymentVerification !== "function") throw new TypeError("onPaymentVerification must be a function.");
  const recordPaymentOutcome = (chainId, outcome) => {
    try { onPaymentVerification({ chainId: Number(chainId), outcome }); } catch {}
  };

  return async function handle(request) {
    const requestId = randomUUID();
    let corsHeaders = {};
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const method = request.method.toUpperCase();

      if (path === "/v1/operations/payment-intake" && (method === "GET" || method === "POST")) {
        authenticateOperations(request);
        if (method === "GET") return jsonResponse({ paused: await paymentIntakePaused() });
        if (typeof store.setPaymentIntakePaused !== "function") throw apiError(501, "payment_intake_control_unavailable");
        const body = await readJson(request);
        if (typeof body.paused !== "boolean" || Object.keys(body).some((key) => key !== "paused")) {
          throw apiError(400, "paused_boolean_required");
        }
        // Opening production intake must re-check the same database and RPC
        // conditions exposed by readiness. Pausing must remain available during outages.
        if (paymentMode === "production" && body.paused === false) {
          const readiness = await handle(new Request(new URL("/readyz", request.url)));
          if (!readiness.ok) throw apiError(503, "production_readiness_required");
        }
        let state;
        try {
          state = await store.setPaymentIntakePaused({ paused: body.paused, actor: "operations-bearer" });
        } catch {
          throw apiError(503, "payment_intake_control_unavailable");
        }
        runtimePaymentsPaused = state.paused;
        logger({ type: "payment_intake_control_changed", paused: state.paused, updatedAt: state.updatedAt || null });
        return jsonResponse({ ok: true, paused: state.paused, updatedAt: state.updatedAt || null });
      }

      if (path === "/healthz" && method === "GET") return jsonResponse({ ok: true });

      if (path === "/readyz" && method === "GET") {
        let databaseHealthy = false;
        let paymentControlHealthy = true;
        let paused = Boolean(runtimePaymentsPaused);
        try {
          databaseHealthy = typeof store.checkDatabase === "function" && await store.checkDatabase() === true;
        } catch { databaseHealthy = false; }
        try { paused = await paymentIntakePaused(); }
        catch { paymentControlHealthy = false; paused = true; }
        const networks = await Promise.all(Object.entries(configuredRpcUrls).map(async ([rawChainId, endpoints]) => {
          const chainId = Number(rawChainId);
          const network = networkRegistry[chainId];
          const checks = await Promise.all(endpoints.map(async (endpoint) => {
            try {
              let rpcId = 0;
              const rpc = async (method, params) => {
                const endpointUrl = new URL(endpoint);
                if (endpointUrl.protocol !== "https:" || endpointUrl.username || endpointUrl.password || endpointUrl.hash) {
                  throw new Error("readiness_rpc_configuration_error");
                }
                const id = ++rpcId;
                const response = await fetchImpl(endpoint, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  redirect: "error",
                  cache: "no-store",
                  signal: AbortSignal.timeout(5000),
                  body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
                });
                if (!response.ok) throw new Error("readiness_rpc_http_error");
                const payload = await response.json();
                if (payload?.error || payload?.id !== id) throw new Error("readiness_rpc_response_error");
                return payload.result;
              };
              if (Number(BigInt(await rpc("eth_chainId", []))) !== chainId) return false;
              let tokenContractsHealthy = true;
              let finalitySupported = true;
              if (network.environment === "production") {
                const tokens = Object.values(network.tokens || {});
                if (tokens.length === 0) tokenContractsHealthy = false;
                const finalized = await rpc("eth_getBlockByNumber", ["finalized", false]);
                finalitySupported = typeof finalized?.number === "string" && /^0x[0-9a-f]+$/i.test(finalized.number)
                  && typeof finalized?.hash === "string" && /^0x[0-9a-f]{64}$/i.test(finalized.hash);
                for (const token of tokens) {
                  const code = await rpc("eth_getCode", [token.address, "latest"]);
                  if (typeof code !== "string" || !/^0x(?:[0-9a-f]{2})+$/i.test(code)) tokenContractsHealthy = false;
                  const decimalsResult = await rpc("eth_call", [{ to: token.address, data: "0x313ce567" }, "latest"]);
                  if (typeof decimalsResult !== "string" || !/^0x[0-9a-f]+$/i.test(decimalsResult)
                    || BigInt(decimalsResult) !== BigInt(token.decimals)) tokenContractsHealthy = false;
                }
                return { healthy: tokenContractsHealthy && finalitySupported, tokenContractsHealthy, finalitySupported };
              }
              return { healthy: true, tokenContractsHealthy: null, finalitySupported: null };
            } catch { return false; }
          }));
          const rpcEndpointsHealthy = checks.filter((check) => check && check.healthy).length;
          const productionTokenChecksRequired = network.environment === "production";
          const productionFinalitySupported = productionTokenChecksRequired
            ? checks.length > 0 && checks.every((check) => check && check.finalitySupported)
            : null;
          const productionTokenContractsVerified = productionTokenChecksRequired
            ? checks.length > 0 && checks.every((check) => check && check.tokenContractsHealthy)
            : null;
          const distinctOrigins = new Set(endpoints.map(endpoint => {
            try { return new URL(endpoint).origin; } catch { return null; }
          }).filter(Boolean)).size;
          return {
            chainId,
            name: network.name,
            environment: network.environment || "testnet",
            rpcEndpointsConfigured: endpoints.length,
            rpcEndpointsHealthy,
            productionTokenContractsVerified,
            productionFinalitySupported,
            productionProviderDiversity: productionTokenChecksRequired ? distinctOrigins >= 2 : null,
            tokenAllowlist: Object.values(network.tokens || {}).map(({ symbol, address, decimals }) => ({ symbol, address, decimals })),
          };
        }));
        const ok = databaseHealthy && paymentControlHealthy && networks.length > 0 && networks.every((network) =>
          network.rpcEndpointsHealthy === network.rpcEndpointsConfigured &&
          (network.environment !== "production" || network.productionProviderDiversity));
        return jsonResponse({ ok, databaseHealthy, paymentControlHealthy, paymentMode, productionPaymentsEnabled: paymentMode === "production", paymentsPaused: paused, networks }, ok ? 200 : 503);
      }

      if (path === "/v1/merchant/session" && method === "POST") {
        const body = await readJson(request);
        if (typeof body.apiKey !== "string" || !/^ajop_[A-Za-z0-9_-]{40,64}$/.test(body.apiKey)) {
          throw apiError(400, "invalid_merchant_credentials");
        }
        const merchant = await store.findMerchantByApiKeyHash(sha256(body.apiKey));
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const network = networkFor(merchant.chainId);
        const token = tokenMetadata(network, merchant.tokenAddress, merchant);
        const sessionCookie = `${MERCHANT_SESSION_COOKIE}=${await createMerchantSession(merchant)}; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Strict`;
        return jsonResponse({ merchant: { id: merchant.id, name: merchant.name, accessRole: merchant.accessRole || "owner" }, chainId: merchant.chainId, networkName: network.name, environment: network.environment || "testnet", tokenAddress: merchant.tokenAddress, tokenSymbol: token.symbol, tokenDecimals: token.decimals, recipient: merchant.recipient }, 200, { "set-cookie": sessionCookie });
      }

      if (path === "/v1/merchant/session" && method === "GET") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_session");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const network = networkFor(merchant.chainId);
        const token = tokenMetadata(network, merchant.tokenAddress, merchant);
        return jsonResponse({ merchant: { id: merchant.id, name: merchant.name, accessRole: merchant.accessRole || "owner" }, chainId: merchant.chainId, networkName: network.name, environment: network.environment || "testnet", tokenAddress: merchant.tokenAddress, tokenSymbol: token.symbol, tokenDecimals: token.decimals, recipient: merchant.recipient });
      }

      if (path === "/v1/merchant/session" && method === "DELETE") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_session");
        if (merchant.sessionId && typeof store.revokeMerchantSession === "function") {
          await store.revokeMerchantSession({ sessionId: merchant.sessionId, merchantId: merchant.id });
        }
        const clearCookie = `${MERCHANT_SESSION_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
        return jsonResponse({ ok: true }, 200, { "set-cookie": clearCookie });
      }

      if (path === "/v1/merchant/sessions/revoke-all" && method === "POST") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_session");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if (typeof store.revokeAllMerchantSessions !== "function") throw apiError(501, "merchant_session_storage_unavailable");
        const revokedSessions = await store.revokeAllMerchantSessions({ merchantId: merchant.id });
        const clearCookie = `${MERCHANT_SESSION_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
        return jsonResponse({ ok: true, revokedSessions }, 200, { "set-cookie": clearCookie });
      }

      if (path === "/v1/merchant/access-keys" && (method === "GET" || method === "POST")) {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_session");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if ((merchant.accessRole || "owner") !== "owner") throw apiError(403, "merchant_insufficient_role");
        if (method === "GET") {
          if (typeof store.listMerchantAccessKeys !== "function") throw apiError(501, "merchant_access_key_management_unavailable");
          const rawLimit = url.searchParams.get("limit");
          const rawOffset = url.searchParams.get("offset");
          const limit = rawLimit === null ? 50 : Number(rawLimit);
          const offset = rawOffset === null ? 0 : Number(rawOffset);
          if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) throw apiError(400, "invalid_pagination");
          const result = await store.listMerchantAccessKeys({ merchantId: merchant.id, limit, offset });
          return jsonResponse({ accessKeys: result.accessKeys.map((key) => ({
            id: key.id, label: key.label, role: key.role,
            createdAt: isoDate(key.created_at), revokedAt: isoDate(key.revoked_at),
          })), total: result.total, limit, offset, nextOffset: result.nextOffset });
        }
        if (typeof store.createMerchantAccessKey !== "function") throw apiError(501, "merchant_access_key_management_unavailable");
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["label", "role"].includes(key)) || typeof body.label !== "string" || body.label.trim().length < 1 || body.label.trim().length > 80 || !["operator", "finance", "viewer"].includes(body.role)) {
          throw apiError(400, "invalid_access_key_input");
        }
        const apiKey = `ajop_${randomBytes(32).toString("base64url")}`;
        const created = await store.createMerchantAccessKey({ id: randomUUID(), merchantId: merchant.id, label: body.label.trim(), role: body.role, apiKeyHash: sha256(apiKey) });
        return jsonResponse({ accessKey: { id: created.id, label: created.label, role: created.role, created: true }, apiKey }, 201);
      }

      const accessKeyRevokeMatch = /^\/v1\/merchant\/access-keys\/([0-9a-f-]{36})$/.exec(path);
      if (accessKeyRevokeMatch && method === "DELETE") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_session");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if ((merchant.accessRole || "owner") !== "owner") throw apiError(403, "merchant_insufficient_role");
        if (!ORDER_ID.test(accessKeyRevokeMatch[1])) throw apiError(404, "merchant_access_key_not_found");
        if (typeof store.revokeMerchantAccessKey !== "function") throw apiError(501, "merchant_access_key_management_unavailable");
        const result = await store.revokeMerchantAccessKey({ merchantId: merchant.id, keyId: accessKeyRevokeMatch[1] });
        if (!result.found) throw apiError(404, "merchant_access_key_not_found");
        return jsonResponse({ ok: true, revokedSessions: result.revokedSessions });
      }

      if (path === "/v1/merchant/security/audit" && method === "GET") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_session");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if ((merchant.accessRole || "owner") !== "owner") throw apiError(403, "merchant_insufficient_role");
        if (typeof store.listMerchantSecurityAudit !== "function") throw apiError(501, "merchant_security_audit_unavailable");
        const rawLimit = url.searchParams.get("limit");
        const rawOffset = url.searchParams.get("offset");
        const limit = rawLimit === null ? 25 : Number(rawLimit);
        const offset = rawOffset === null ? 0 : Number(rawOffset);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
          throw apiError(400, "invalid_pagination");
        }
        const result = await store.listMerchantSecurityAudit({ merchantId: merchant.id, limit, offset });
        return jsonResponse({ events: result.events, total: result.total, limit, offset, nextOffset: offset + limit < result.total ? offset + limit : null });
      }

      if (path === "/v1/merchant/webhooks" && method === "GET") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if (typeof store.listMerchantWebhookEndpoints !== "function") throw apiError(501, "webhook_management_unavailable");
        const endpoints = await store.listMerchantWebhookEndpoints({ merchantId: merchant.id });
        return jsonResponse({ endpoints: endpoints.map((endpoint) => ({
          id: endpoint.id,
          host: new URL(endpoint.url).hostname,
          eventTypes: endpoint.event_types,
          active: endpoint.active,
          createdAt: isoDate(endpoint.created_at),
          deactivatedAt: isoDate(endpoint.deactivated_at),
        })) });
      }

      const webhookDeactivateMatch = /^\/v1\/merchant\/webhooks\/([0-9a-f-]{36})$/.exec(path);
      if (webhookDeactivateMatch && method === "DELETE") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const endpointId = webhookDeactivateMatch[1];
        if (!ORDER_ID.test(endpointId)) throw apiError(404, "webhook_endpoint_not_found");
        if (typeof store.deactivateMerchantWebhookEndpoint !== "function") throw apiError(501, "webhook_management_unavailable");
        const endpoint = await store.deactivateMerchantWebhookEndpoint({ merchantId: merchant.id, endpointId });
        if (!endpoint) throw apiError(404, "webhook_endpoint_not_found");
        return jsonResponse({ ...endpoint });
      }

      const webhookDeliveriesMatch = /^\/v1\/merchant\/webhooks\/([0-9a-f-]{36})\/deliveries$/.exec(path);
      if (webhookDeliveriesMatch && method === "GET") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const endpointId = webhookDeliveriesMatch[1];
        if (!ORDER_ID.test(endpointId)) throw apiError(404, "webhook_endpoint_not_found");
        const limitValue = url.searchParams.get("limit") || "100";
        const offsetValue = url.searchParams.get("offset") || "0";
        if (!/^\d+$/.test(limitValue) || !/^\d+$/.test(offsetValue)) throw apiError(400, "invalid_pagination");
        const limit = Number(limitValue);
        const offset = Number(offsetValue);
        if (limit < 1 || limit > 500 || offset > 1_000_000) throw apiError(400, "pagination_out_of_range");
        const status = url.searchParams.get("status") || null;
        if (status && !["pending", "delivered", "dead"].includes(status)) throw apiError(400, "invalid_webhook_delivery_status_filter");
        if (typeof store.listMerchantWebhookDeliveries !== "function") throw apiError(501, "webhook_management_unavailable");
        const result = await store.listMerchantWebhookDeliveries({ merchantId: merchant.id, endpointId, limit, offset, status });
        if (!result.endpoint) throw apiError(404, "webhook_endpoint_not_found");
        return jsonResponse({
          endpointId,
          endpointActive: result.endpoint.active,
          deliveries: result.deliveries.map((delivery) => ({
            id: delivery.id,
            eventType: delivery.event_type,
            orderId: delivery.order_id,
            status: delivery.status,
            attempts: delivery.attempts,
            manualRetries: delivery.manual_retries,
            nextAttemptAt: isoDate(delivery.next_attempt_at),
            lastHttpStatus: delivery.last_http_status,
            lastErrorCode: delivery.last_error_code,
            createdAt: isoDate(delivery.created_at),
            deliveredAt: isoDate(delivery.delivered_at),
          })),
          total: result.total,
          limit,
          offset,
        });
      }

      const webhookRetryMatch = /^\/v1\/merchant\/webhooks\/([0-9a-f-]{36})\/deliveries\/([0-9a-f-]{36})\/retry$/.exec(path);
      if (webhookRetryMatch && method === "POST") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const [, endpointId, deliveryId] = webhookRetryMatch;
        if (!ORDER_ID.test(endpointId) || !ORDER_ID.test(deliveryId)) throw apiError(404, "webhook_delivery_not_found");
        if (typeof store.retryMerchantWebhookDelivery !== "function") throw apiError(501, "webhook_management_unavailable");
        const result = await store.retryMerchantWebhookDelivery({ merchantId: merchant.id, endpointId, deliveryId });
        if (!result.found) throw apiError(404, "webhook_delivery_not_found");
        if (!result.retryable) throw apiError(409, result.reason === "endpoint_inactive" ? "webhook_endpoint_inactive" : "webhook_delivery_not_retryable");
        return jsonResponse({ deliveryId, status: result.status, manualRetries: result.manualRetries });
      }

      const publicMatch = /^\/v1\/public\/orders\/([0-9a-f-]{36})(?:\/(transactions|offline-intents))?$/.exec(path);
      if (method === "OPTIONS" && publicMatch) {
        const orderId = publicMatch[1];
        if (!ORDER_ID.test(orderId)) throw apiError(404, "order_not_found");
        const order = await store.getOrderForCors(orderId);
        if (!order) throw apiError(404, "order_not_found");
        corsHeaders = corsForOrigin(request.headers.get("origin"), order.allowedOrigins, { preflight: true });
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      if (path === "/v1/merchant/orders" && method === "GET") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const network = networkFor(merchant.chainId);
        if (!rpcUrlFor(merchant.chainId)) throw apiError(503, "merchant_chain_rpc_not_configured");
        if (!isTokenAllowedForNetwork(merchant.tokenAddress, network)) throw apiError(503, "merchant_token_not_supported_on_chain");
        if (typeof store.listMerchantOrders !== "function") throw apiError(501, "merchant_order_export_unavailable");
        const limitValue = url.searchParams.get("limit") || "100";
        const offsetValue = url.searchParams.get("offset") || "0";
        if (!/^\d+$/.test(limitValue) || !/^\d+$/.test(offsetValue)) throw apiError(400, "invalid_pagination");
        const limit = Number(limitValue);
        const offset = Number(offsetValue);
        if (limit < 1 || limit > 500 || offset > 1_000_000) throw apiError(400, "pagination_out_of_range");
        const filters = parseOrderFilters(url.searchParams);
        const result = await store.listMerchantOrders({ merchantId: merchant.id, limit, offset, filters });
        const orders = result.orders.map((order) => ({ ...publicOrder(order, network), payerAddress: order.payer || order.expectedPayer || null }));
        if (url.searchParams.get("format") === "csv") {
          return new Response(merchantOrdersCsv(orders), {
            status: 200,
            headers: {
              "content-type": "text/csv; charset=utf-8",
              "content-disposition": "attachment; filename=ajolopeso-orders.csv",
              "cache-control": "no-store",
            },
          });
        }
        return jsonResponse({ orders, total: result.total, limit, offset, filters, nextOffset: offset + orders.length < result.total ? offset + orders.length : null });
      }

      const cancelMatch = /^\/v1\/merchant\/orders\/([0-9a-f-]{36})\/cancel$/.exec(path);
      if (cancelMatch && method === "POST") {
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const orderId = cancelMatch[1];
        if (!ORDER_ID.test(orderId)) throw apiError(404, "order_not_found");
        if (typeof store.cancelPendingOrder !== "function") throw apiError(501, "merchant_order_cancellation_unavailable");
        const cancellation = await store.cancelPendingOrder({ merchantId: merchant.id, orderId });
        const order = cancellation?.order;
        if (!order) throw apiError(404, "order_not_found");
        if (order.status === "cancelled") {
          return jsonResponse({ ...publicOrder(order, networkFor(order.chainId)), replayed: !cancellation.changed, latePaymentNote: "Una transferencia enviada después de cancelar no puede revertirse y requiere revisión manual." });
        }
        if (order.status === "expired") throw apiError(409, "order_expired");
        if (order.status === "pending" && order.submittedTransactionHash) throw apiError(409, "order_payment_already_submitted");
        if (order.status !== "cancelled") throw apiError(409, `order_${order.status}_not_cancellable`);
        return jsonResponse({ ...publicOrder(order, networkFor(order.chainId)), replayed: !cancellation.changed, latePaymentNote: "Una transferencia enviada después de cancelar no puede revertirse y requiere revisión manual." });
      }

      if (path === "/v1/merchant/orders" && method === "POST") {
        if (await paymentIntakePaused()) throw apiError(503, "payments_paused");
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const network = networkFor(merchant.chainId);
        if (!rpcUrlFor(merchant.chainId)) throw apiError(503, "merchant_chain_rpc_not_configured");

        const idempotencyKey = request.headers.get("idempotency-key") || "";
        if (!IDEMPOTENCY_KEY.test(idempotencyKey)) throw apiError(400, "valid_idempotency_key_required");
        const body = await readJson(request);
        if (typeof body.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(body.amountAtomic)) {
          throw apiError(400, "amount_atomic_must_be_positive_decimal");
        }
        const amount = BigInt(body.amountAtomic);
        if (amount <= 0n || amount > UINT256_MAX) throw apiError(400, "amount_atomic_out_of_range");
        const expectedPayer = body.expectedPayer == null ? null : normalizeAddress(body.expectedPayer, "expected_payer");
        if (Number(merchant.chainId) === 5042 && (!expectedPayer || /^0x0{40}$/i.test(expectedPayer))) {
          throw apiError(400, "arc_expected_payer_required");
        }
        const paymentMethod = body.paymentMethod || "direct";
        if (!["direct", "base-invoice-router"].includes(paymentMethod)) throw apiError(400, "invalid_payment_method");
        if (paymentMethod === "base-invoice-router" && (!routerConfig || Number(merchant.chainId) !== 8453 ||
            !expectedPayer || /^0x0{40}$/i.test(expectedPayer) || BigInt(body.amountAtomic) > 1000000000000n)) {
          throw apiError(400, "router_configuration_or_payer_invalid");
        }
        const ttlSeconds = body.ttlSeconds === undefined ? 900 : body.ttlSeconds;
        if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 86400) {
          throw apiError(400, "ttl_seconds_must_be_between_60_and_86400");
        }

        const createdAt = now();
        const expiresAt = new Date(createdAt + ttlSeconds * 1000).toISOString();
        const id = randomUUID();
        const orderNonce = BigInt(`0x${randomBytes(32).toString("hex")}`).toString();
        const tokenAddress = normalizeAddress(merchant.tokenAddress, "merchant_token_address");
        if (!isTokenAllowedForNetwork(tokenAddress, network)) throw apiError(503, "merchant_token_not_supported_on_chain");
        const recipient = normalizeAddress(merchant.recipient, "merchant_recipient");
        if (network.environment === "production" && (!merchant.recipientVerifiedAt ||
            merchant.recipientVerifiedAddress?.toLowerCase() !== recipient)) {
          throw apiError(503, "merchant_recipient_unverified");
        }
          if (network.environment === "production" && recipient === `0x${"0".repeat(40)}`) {
            throw apiError(503, "merchant_recipient_zero_address");
          }
          if (network.environment === "production" && expectedPayer === recipient) {
            throw apiError(400, "production_self_payment_not_allowed");
          }
        const tokenDisplay = tokenMetadata(network, tokenAddress, merchant);
        const canonical = JSON.stringify({
          merchantId: merchant.id,
          id,
          chainId: merchant.chainId,
          tokenAddress,
          recipient,
          amountAtomic: amount.toString(),
          orderNonce,
          expectedPayer,
          expiresAt,
          ...(paymentMethod === "base-invoice-router" ? { paymentMethod, routerAddress: routerConfig.address.toLowerCase() } : {}),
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
          chainId: merchant.chainId,
          tokenAddress,
          tokenSymbol: tokenDisplay.symbol,
          tokenDecimals: tokenDisplay.decimals,
          recipient,
          ...(paymentMethod === "base-invoice-router" ? { paymentMethod, routerAddress: routerConfig.address.toLowerCase(), routerRuntimeSha256: routerConfig.runtimeSha256 } : {}),
        }));

        if (paymentMethod === "base-invoice-router") {
          try {
            await inspectRouterInvoice({ order: { chainId: 8453, tokenAddress, recipient, expectedPayer,
              amountAtomic: amount.toString(), orderHash, expiresAt }, router: routerConfig.address,
              runtimeSha256: routerConfig.runtimeSha256, rpcUrls: rpcUrlFor(8453), fetchImpl });
          } catch { throw apiError(503, "router_configuration_unverified"); }
        }
        let created;
        try {
          created = await store.createOrGetOrder({
            id,
            merchantId: merchant.id,
            chainId: merchant.chainId,
            tokenAddress,
            tokenSymbol: tokenDisplay.symbol,
            tokenDecimals: tokenDisplay.decimals,
            recipient,
            amountAtomic: amount.toString(),
            orderNonce,
            orderHash,
            expectedPayer,
            customerTokenHash,
            idempotencyKey,
            requestDigest,
            expiresAt,
            paymentMethod,
            routerAddress: paymentMethod === "base-invoice-router" ? routerConfig.address : null,
            routerRuntimeSha256: paymentMethod === "base-invoice-router" ? routerConfig.runtimeSha256 : null,
          });
        } catch (error) {
          if (error?.code === "payments_paused") throw apiError(503, "payments_paused");
          if (error?.code === "payment_intake_control_unavailable") throw apiError(503, "payment_intake_control_unavailable");
          throw error;
        }
        const { order, replayed } = created;
        if (order.requestDigest !== requestDigest) throw apiError(409, "idempotency_key_reused_with_different_order");
        if (order.customerTokenHash !== customerTokenHash) throw apiError(409, "idempotency_replay_after_merchant_key_rotation");

        return jsonResponse({
          ...publicOrder(order, network),
          customerToken: publicToken,
          ...(order.paymentMethod === "base-invoice-router" ? { routerInstructions: buildRouterInvoiceCalls(order, order.routerAddress) } : {}),
          replayed,
        }, replayed ? 200 : 201);
      }

      const fulfillmentMatch = /^\/v1\/merchant\/orders\/([0-9a-f-]{36})\/fulfillment-grant$/.exec(path);
      if (fulfillmentMatch) {
        if (method !== "POST") throw apiError(405, "method_not_allowed");
        const orderId = fulfillmentMatch[1];
        if (!ORDER_ID.test(orderId)) throw apiError(404, "order_not_found");
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const network = networkFor(merchant.chainId);
        if (!rpcUrlFor(merchant.chainId)) throw apiError(503, "merchant_chain_rpc_not_configured");
        if (!isTokenAllowedForNetwork(merchant.tokenAddress, network)) throw apiError(503, "merchant_token_not_supported_on_chain");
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

      const merchantRefundsMatch = /^\/v1\/merchant\/orders\/([0-9a-f-]{36})\/refunds$/.exec(path);
      if (merchantRefundsMatch && (method === "GET" || method === "POST")) {
        const orderId = merchantRefundsMatch[1];
        if (!ORDER_ID.test(orderId)) throw apiError(404, "order_not_found");
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        if (method === "GET") {
          const refunds = await store.listMerchantRefunds({ merchantId: merchant.id, orderId });
          return jsonResponse({ orderId, refunds });
        }
        const body = await readJson(request);
        if (typeof body.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(body.amountAtomic)) throw apiError(400, "refund_amount_must_be_positive_decimal");
        const amount = BigInt(body.amountAtomic);
        if (amount <= 0n || amount > UINT256_MAX) throw apiError(400, "refund_amount_out_of_range");
        const expiresAt = new Date(now() + 30 * 60 * 1000).toISOString();
        const result = await store.createMerchantRefundIntent({
          id: randomUUID(),
          merchantId: merchant.id,
          orderId,
          amountAtomic: amount.toString(),
          expiresAt,
        });
        if (!result.ok) {
          if (result.reason === "order_not_found") throw apiError(404, "order_not_found");
          if (result.reason === "order_not_confirmed") throw apiError(409, "order_not_confirmed");
          if (result.reason === "original_payer_unavailable") throw apiError(409, "refund_original_payer_unavailable");
          if (result.reason === "refund_exceeds_remaining_amount") throw apiError(409, "refund_exceeds_remaining_amount");
          throw apiError(409, "refund_intent_unavailable");
        }
        const network = networkFor(result.refund.chainId);
        return jsonResponse({
          ...result.refund,
          networkName: network.name,
          environment: network.environment || "testnet",
          tokenSymbol: Object.values(network.tokens || {}).find((token) => token.address.toLowerCase() === result.refund.tokenAddress.toLowerCase())?.symbol || null,
          tokenDecimals: Object.values(network.tokens || {}).find((token) => token.address.toLowerCase() === result.refund.tokenAddress.toLowerCase())?.decimals ?? null,
          instructions: "Esta intención solo reserva el importe. El comercio debe enviar la transferencia de tokens desde su propia cartera y presentar el hash para su verificación.",
        }, 201);
      }

      const refundTransactionMatch = /^\/v1\/merchant\/refunds\/([0-9a-f-]{36})\/transactions$/.exec(path);
      const refundCancelMatch = /^\/v1\/merchant\/refunds\/([0-9a-f-]{36})$/.exec(path);
      if (refundCancelMatch && method === "DELETE") {
        const refundId = refundCancelMatch[1];
        if (!ORDER_ID.test(refundId)) throw apiError(404, "refund_not_found");
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const cancelled = await store.cancelMerchantRefundIntent({ merchantId: merchant.id, refundId });
        if (!cancelled) throw apiError(409, "refund_intent_already_submitted_or_closed");
        return jsonResponse({ refundId, status: "cancelled" });
      }
      if (refundTransactionMatch && method === "POST") {
        const refundId = refundTransactionMatch[1];
        if (!ORDER_ID.test(refundId)) throw apiError(404, "refund_not_found");
        const merchant = await authenticateMerchant(request);
        if (!merchant) throw apiError(401, "invalid_merchant_credentials");
        if (merchant.disabledAt) throw apiError(403, "merchant_disabled");
        const body = await readJson(request);
        if (typeof body.transactionHash !== "string" || !TX_HASH.test(body.transactionHash)) throw apiError(400, "invalid_transaction_hash");
        const transactionHash = body.transactionHash.toLowerCase();
        const refund = await store.getMerchantRefund({ merchantId: merchant.id, refundId });
        if (!refund) throw apiError(404, "refund_not_found");
        if (!rpcUrlFor(refund.chainId)) throw apiError(503, "refund_chain_rpc_not_configured");
        if (refund.status === "confirmed") {
          if (refund.transactionHash === transactionHash) return jsonResponse({ refundId, status: "confirmed", transactionHash, replayed: true });
          throw apiError(409, "refund_already_confirmed");
        }
        if (refund.status !== "pending") throw apiError(409, "refund_not_pending");
        if (refund.submittedTransactionHash && refund.submittedTransactionHash !== transactionHash) throw apiError(409, "different_refund_transaction_already_pending");
        const stored = await store.recordPendingMerchantRefundTransaction({ merchantId: merchant.id, refundId, transactionHash });
        if (!stored) throw apiError(409, "refund_intent_expired_or_transaction_changed");
        let result;
        try {
          result = await verifyMerchantRefund({
            rpcUrl: rpcUrlFor(refund.chainId),
            refund,
            transactionHash,
            minConfirmations,
            fetchImpl,
            networkRegistry,
          });
        } catch (error) {
          if (/^rpc_|RPC request failed|RPC .* failed|fetch failed/i.test(String(error?.message || ""))) throw apiError(503, "refund_chain_verification_temporarily_unavailable");
          if (error?.message === "refund_transaction_not_found") return jsonResponse({ refundId, status: "pending", transactionHash, awaitingChainIndexing: true }, 202);
          await store.rejectMerchantRefundIntent({ merchantId: merchant.id, refundId, transactionHash, resolutionCode: String(error?.message || "refund_transaction_mismatch").replace(/[^a-z0-9_:-]/gi, "_").slice(0, 80) });
          throw apiError(422, "refund_transaction_does_not_match_intent");
        }
        if (result.state === "pending") return jsonResponse({ refundId, status: "pending", ...result }, 202);
        const confirmed = await store.confirmMerchantRefund({
          merchantId: merchant.id,
          refundId,
          transactionHash,
          senderAddress: result.senderAddress,
          blockNumber: result.blockNumber,
        });
        if (!confirmed.confirmed) throw apiError(409, confirmed.reason || "refund_already_claimed_or_intent_changed");
        return jsonResponse({ refundId, status: "confirmed", ...result, replayed: confirmed.replayed }, 200);
      }

      if (publicMatch && method !== "OPTIONS") {
        const [, rawOrderId, action] = publicMatch;
        if (!ORDER_ID.test(rawOrderId)) throw apiError(404, "order_not_found");
        const customerToken = bearerToken(request);
        let order = await store.getPublicOrder(rawOrderId, sha256(customerToken));
        if (!order) throw apiError(404, "order_not_found");
        corsHeaders = corsForOrigin(request.headers.get("origin"), order.allowedOrigins);

        if (order.status === "pending" && !order.submittedTransactionHash && Date.parse(order.expiresAt) <= now()) {
          await store.expireOrder(order.id);
          order = await store.getPublicOrder(rawOrderId, sha256(customerToken));
        }

        if (!action && method === "GET") {
          const paused = await paymentIntakePaused();
          let routerDetails = {};
          if (order.paymentMethod === "base-invoice-router") {
            let state = "paused";
            if (!paused && order.status === "pending") {
              try {
                state = (await inspectRouterInvoice({ order, router: order.routerAddress, runtimeSha256: order.routerRuntimeSha256,
                  rpcUrls: rpcUrlFor(8453), fetchImpl })).state;
              } catch { throw apiError(503, "router_configuration_unverified"); }
            }
            const calls = state === "ready" ? buildRouterInvoiceCalls(order, order.routerAddress) : null;
            routerDetails = { routerState: state, ...(calls ? { routerPayment: { approveExact: calls.approveExact, pay: calls.pay } } : {}) };
          }
          return jsonResponse({ ...publicOrder(order, networkFor(order.chainId)), paymentsPaused: paused, ...routerDetails }, 200, corsHeaders);
        }
        const recoveringExpiredPayment = order.status === "expired" && action === "transactions" && method === "POST"
          && networkFor(order.chainId).environment === "production";
        if (order.status !== "pending" && !recoveringExpiredPayment) throw apiError(409, `order_${order.status}`);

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
            if (order.paymentMethod === "base-invoice-router") {
              result = await verifyBaseRouterPayment({ order, router: order.routerAddress,
                runtimeSha256: order.routerRuntimeSha256, transactionHash: txHash,
                payerAuthorization: body.payerAuthorization, rpcUrls: rpcUrlFor(order.chainId), fetchImpl,
                claimTxHash: (claim) => store.claimTransactionAndConfirm(claim) });
            } else result = await verifyAjopPayment({
              rpcUrl: rpcUrlFor(order.chainId),
              orderId: order.id,
              transactionHash: txHash,
              payerAuthorization: body.payerAuthorization,
              loadOrder: (id) => store.getOrder(id),
              claimTxHash: (claim) => store.claimTransactionAndConfirm(claim),
              minConfirmations,
              fetchImpl,
              networkRegistry,
            });
          } catch (error) {
            const message = String(error?.message || "");
            if (message === "router_transaction_awaiting_indexing") {
              recordPaymentOutcome(order.chainId, "rpc_unavailable");
              throw apiError(503, "transaction_awaiting_chain_indexing");
            }
            if (["router_rpc_unavailable", "router_providers_disagree"].includes(message)) {
              recordPaymentOutcome(order.chainId, "rpc_unavailable");
              throw apiError(503, "chain_verification_temporarily_unavailable");
            }
            if (networkFor(order.chainId).environment === "production" && /^Transaction is not yet available on /.test(message)) {
              recordPaymentOutcome(order.chainId, "rpc_unavailable");
              throw apiError(503, "transaction_awaiting_chain_indexing");
            }
            if (/^rpc_request_failed$|RPC request failed|RPC .* failed|RPC .* returned|fetch failed/i.test(message)) {
              recordPaymentOutcome(order.chainId, "rpc_unavailable");
              throw apiError(503, "chain_verification_temporarily_unavailable");
            }
            if (error?.code === "transaction_already_claimed") {
              recordPaymentOutcome(order.chainId, "duplicate");
              throw apiError(409, error.code);
            }
            recordPaymentOutcome(order.chainId, "rejected");
            throw apiError(422, "transaction_does_not_match_order");
          }

          if (result.state === "pending") {
            // An expired order may be checked again, but is never reopened for new payments.
            // Only a finalized, in-window production receipt can settle it.
            if (!recoveringExpiredPayment) {
              const recorded = await store.recordPendingTransaction({ orderId: order.id, transactionHash: txHash });
              if (!recorded) throw apiError(409, "transaction_already_claimed_or_order_changed");
            }
            recordPaymentOutcome(order.chainId, "pending");
          } else if (result.state === "confirmed") {
            recordPaymentOutcome(order.chainId, "confirmed");
          }
          return jsonResponse(paymentSummary(result), result.state === "confirmed" ? 200 : 202, corsHeaders);
        }

        if (action === "offline-intents" && method === "POST") {
          if (await paymentIntakePaused()) throw apiError(503, "payments_paused");
          if (Number(order.chainId) !== CHAIN_ID) throw apiError(501, "offline_intents_only_support_arbitrum_sepolia");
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
      return jsonResponse({ error: code, requestId }, status, { ...corsHeaders, ...(error?.retryAfter ? { "retry-after": String(error.retryAfter) } : {}) });
    }
  };
}

export { CHAIN_ID };
