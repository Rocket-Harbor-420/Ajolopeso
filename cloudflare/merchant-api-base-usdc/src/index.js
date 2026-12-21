import { productionPayments } from "./production-payments.js";
import { sharedRpcHealth } from "./lib/shared-rpc-health.js";
import { configuredRpcUrls, selectHealthyRpcPair } from "./lib/rpc-quorum.js";
import { verifyRecipientSignature } from "./lib/recipient-proof.js";
import { staffMayAccess, listStaff, createStaff, changeStaff } from "./lib/staff.js";
import { appendAccountingEntry, accountingReport } from "./lib/accounting.js";
import { verifyAjopBaseUsdcPayment } from "./lib/merchant-verifier.js";
import { OPENAPI } from "./openapi.js";
import { DASHBOARD_HTML } from "./dashboard.js";
import { CHECKOUT_HTML } from "./checkout.js";
import { OPERATIONS_HTML } from "./operations.js";
import { initializeWebhooks, registerWebhook, dispatchWebhooks } from "./lib/webhooks.js";
import { initializeRefunds, createRefund, refundOrder } from "./lib/refunds.js";
import { initializeOrderContext, normalizeOrderDescription } from "./lib/order-context.js";
import { inspectRouterInvoice, routerCalls, verifyRouterPayment, verifyRouterSettlement } from "./lib/base-invoice-router.js";
import { initializeRouterScan, reconcileRouterEvents, resolveRouterScanIssue, routerScanConfig, routerScanReady } from "./lib/router-reconciliation.js";

const CHAIN_ID = 8453;
const TOKEN = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const TOKEN_CHECKSUM = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TOKEN_DECIMALS = 6;
const UINT256_MAX = (1n << 256n) - 1n;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TX_HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{8,128}$/;

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function fail(status, code) {
  const error = new Error(code);
  error.status = status;
  error.code = code;
  throw error;
}

function normalizeAddress(value) {
  if (typeof value !== "string" || !ADDRESS.test(value) || /^0x0{40}$/i.test(value)) fail(400, "invalid_evm_address");
  return value.toLowerCase();
}

function hex(bytes) {
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function enforceRateLimit(db, scope, limit, windowSeconds = 60) {
  const windowStart = Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds;
  const rateKey = await digest(`ajolopeso-rate-v1\n${scope}`);
  let row;
  try {
    row = await db.prepare(
      `INSERT INTO ajopeso_rate_limits (rate_key, window_start, hits, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(rate_key) DO UPDATE SET
         hits = CASE WHEN ajopeso_rate_limits.window_start = excluded.window_start THEN ajopeso_rate_limits.hits + 1 ELSE 1 END,
         window_start = excluded.window_start,
         updated_at = excluded.updated_at
       RETURNING hits, window_start`,
    ).bind(rateKey, windowStart, new Date().toISOString()).first();
  } catch { fail(503, "rate_limit_store_unavailable"); }
  if (!row || Number(row.hits) > limit) {
    const retryAfterSeconds = Math.max(1, windowStart + windowSeconds - Math.floor(Date.now() / 1000));
    const error = new Error("rate_limited");
    error.status = 429;
    error.code = "rate_limited";
    error.retryAfter = retryAfterSeconds;
    throw error;
  }
}

async function enforceClientIpLimit(request, env, db, pathScope) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!/^[0-9a-f:.]{7,45}$/i.test(ip) || typeof env.RATE_LIMIT_HMAC_SECRET !== "string" || env.RATE_LIMIT_HMAC_SECRET.length < 32) {
    fail(503, "client_rate_limit_unavailable");
  }
  const scope = await hmac(env.RATE_LIMIT_HMAC_SECRET, `ajolopeso-client-rate-v1\n${pathScope}\n${ip}`);
  const limit = pathScope === "operations" ? 60 : pathScope === "merchant" ? 120 : 180;
  await enforceRateLimit(db, `client:${scope}`, limit);
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)))))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function randomToken(bytes = 32) {
  const value = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function equalSecret(left, right) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let diff = a.length ^ b.length;
  const size = Math.max(a.length, b.length);
  for (let i = 0; i < size; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

function jsonArray(value, fallback = []) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : fallback;
  } catch { return fallback; }
}

async function readJson(request) {
  const type = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") fail(415, "application_json_required");
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > 16_384) fail(413, "request_body_too_large");
  const reader = request.body?.getReader();
  if (!reader) fail(400, "invalid_json_body");
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16_384) {
        await reader.cancel();
        fail(413, "request_body_too_large");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch { fail(400, "invalid_json_body"); }
}

function bearer(request) {
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get("authorization") || "");
  if (!match) fail(401, "missing_or_invalid_bearer_token");
  return match[1];
}

function cors(origin, allowedOrigins) {
  if (!origin) return {};
  if (!allowedOrigins.includes(origin)) fail(403, "origin_not_allowed");
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type, Idempotency-Key",
    "access-control-max-age": "600",
    vary: "Origin",
  };
}

function mappedOrder(row, allowedOrigins = []) {
  if (!row) return null;
  return {
    id: row.id,
    merchantId: row.merchant_id,
    merchantName: row.merchant_name || null,
    description: row.order_description || null,
    refundStatus: row.refund_status || null,
    refundTransactionHash: row.refund_status === 'confirmed' ? row.refund_transaction_hash || null : null,
    status: row.status,
    chainId: Number(row.chain_id),
    tokenAddress: row.token_address,
    tokenSymbol: "USDC",
    tokenDecimals: TOKEN_DECIMALS,
    recipient: row.recipient,
    amountAtomic: String(row.amount_atomic),
    orderNonce: String(row.order_nonce),
    orderHash: row.order_hash,
    expectedPayer: row.expected_payer || null,
    paymentMethod: row.payment_method || "direct",
    routerAddress: row.router_address || null,
    routerRuntimeSha256: row.router_runtime_sha256 || null,
    payer: row.payer_address || row.expected_payer || null,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    transactionHash: row.transaction_hash || null,
    submittedTransactionHash: row.submitted_transaction_hash || null,
    confirmedBlock: row.confirmed_block == null ? null : String(row.confirmed_block),
    requestDigest: row.request_digest,
    customerTokenHash: row.customer_token_sha256,
    allowedOrigins,
  };
}

function publicOrder(order) {
  const status = order.status === "pending" && Date.parse(order.expiresAt) <= Date.now() ? "expired" : order.status;
  const paymentState = status === "confirmed" ? (order.refundStatus === "confirmed" ? "refunded" : order.refundStatus === "requested" ? "refund_requested" : "confirmed")
    : order.status === "pending" && order.submittedTransactionHash ? "in_review" : status;
  return {
    id: order.id,
    merchantName: order.merchantName || null,
    description: order.description || null,
    status,
    paymentState,
    refundTransactionHash: order.refundTransactionHash || null,
    chainId: CHAIN_ID,
    networkName: "Base Mainnet",
    environment: "production",
    tokenAddress: TOKEN_CHECKSUM,
    tokenSymbol: "USDC",
    tokenDecimals: TOKEN_DECIMALS,
    recipient: order.recipient,
    amountAtomic: order.amountAtomic,
    orderNonce: order.orderNonce,
    orderHash: order.orderHash,
    expectedPayer: order.expectedPayer,
    expiresAt: order.expiresAt,
    createdAt: order.createdAt,
    transactionHash: order.transactionHash,
    submittedTransactionHash: order.submittedTransactionHash,
    confirmedBlock: order.confirmedBlock,
    ...(order.paymentMethod === "base-invoice-router" ? { paymentMethod: order.paymentMethod, routerAddress: order.routerAddress } : {}),
  };
}

function configuredRouter(env, recipient, requireEnabled = true) {
  const address = env.BASE_INVOICE_ROUTER_ADDRESS, treasury = env.BASE_INVOICE_ROUTER_TREASURY;
  const runtimeSha256 = env.BASE_INVOICE_ROUTER_RUNTIME_SHA256;
  if ((requireEnabled && env.BASE_INVOICE_ROUTER_ENABLED !== "true") || !ADDRESS.test(address || "") || /^0x0{40}$/i.test(address) ||
      !ADDRESS.test(treasury || "") || treasury.toLowerCase() !== recipient?.toLowerCase() ||
      !/^[0-9a-f]{64}$/i.test(runtimeSha256 || "")) return null;
  return { address: address.toLowerCase(), treasury: treasury.toLowerCase(), runtimeSha256: runtimeSha256.toLowerCase() };
}

function orderRouter(env, order) {
  // Disabling new router orders must still allow reconciliation of existing payments.
  const config = configuredRouter(env, order.recipient, false);
  if (!config || config.address !== order.routerAddress || config.runtimeSha256 !== order.routerRuntimeSha256) fail(503, "router_configuration_unavailable");
  return config;
}

function rpcUrls(env) {
  return configuredRpcUrls(env);
}

async function rpc(endpoint, method, params, fetchImpl) {
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(6000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) {
    const error = new Error("rpc_http_error");
    error.diagnostic = `http_${Number(response.status) || "error"}`;
    throw error;
  }
  const body = await response.json();
  if (body?.error || body?.id !== 1 || !Object.hasOwn(body || {}, "result")) throw new Error("rpc_response_error");
  return body.result;
}

const healthCache = new Map();

// Retry a rate-limited read once, within a small bounded delay. Never retry
// transaction submission or treat a failed check as healthy.
async function healthFetch(url, options, fetchImpl) {
  const response = await fetchImpl(url, options);
  if (response.status !== 429) return response;
  const header = response.headers?.get("retry-after");
  let delay = 150;
  if (header != null) {
    const seconds = Number(header);
    delay = header.trim() !== "" && Number.isFinite(seconds)
      ? Math.max(0, seconds * 1000) : Math.max(0, Date.parse(header) - Date.now());
  }
  if (!Number.isFinite(delay) || delay > 1000) return response;
  await new Promise(resolve => setTimeout(resolve, delay));
  return fetchImpl(url, { ...options, signal: AbortSignal.timeout(6000) });
}

async function rpcHealth(url, fetchImpl) {
  // Cache only live transport checks. Test transports must remain isolated.
  const live = fetchImpl === fetch;
  const cached = live && healthCache.get(url);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = checkRpcHealth(url, fetchImpl);
  if (live) {
    if (healthCache.size >= 8) healthCache.clear();
    healthCache.set(url, { result, expires: Date.now() + 15000 });
    result.then(value => healthCache.set(url, { result, expires: Date.now() + (value.healthy ? 60000 : 15000) }));
  }
  return result;
}

async function checkRpcHealth(url, fetchImpl) {
  let retryAfterMs = 0;
  let rateLimit = null;
  try {
    const checks = [
      ["chain", "eth_chainId", []],
      ["code", "eth_getCode", [TOKEN_CHECKSUM, "latest"]],
      ["decimals", "eth_call", [{ to: TOKEN_CHECKSUM, data: "0x313ce567" }, "latest"]],
      ["finality", "eth_getBlockByNumber", ["finalized", false]],
    ];
    const failureFor = error => /^http_\d{3}$/.test(error?.diagnostic || "") ? error.diagnostic
      : error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout"
        : error?.message === "rpc_response_error" ? "invalid_rpc_response" : "request_failed";
    const results = [];
    // One bounded read-only batch avoids back-to-back requests consuming a
    // shared provider's short rate-limit window.
    for (let offset = 0; offset < checks.length; offset += 4) {
      const group = checks.slice(offset, offset + 4);
      try {
        const response = await healthFetch(url, {
          method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(6000),
          body: JSON.stringify(group.map(([, method, params], i) => ({ jsonrpc: "2.0", id: offset + i + 1, method, params }))),
        }, fetchImpl);
        if (response.status === 429) {
          const header = response.headers?.get("retry-after");
          const seconds = header && /^\d+$/.test(header.trim()) ? Number(header) : NaN;
          const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header || "") - Date.now();
          if (Number.isSafeInteger(delay) && delay > 0) retryAfterMs = Math.max(retryAfterMs, delay);
          rateLimit = {
            retryAfterSeconds: retryAfterMs ? Math.ceil(retryAfterMs / 1000) : null,
            cloudflareResponse: Boolean(response.headers?.get("cf-ray")),
          };
          results.push(...checks.slice(offset).map(([name]) => ({ name, failure: "http_429" })));
          break;
        }
        if (!response.ok) {
          const error = new Error("rpc_http_error");
          error.diagnostic = `http_${Number(response.status) || "error"}`;
          throw error;
        }
        const batch = await response.json();
        if (!Array.isArray(batch)) throw new Error("rpc_response_error");
        results.push(...group.map(([name], i) => {
          const matches = batch.filter(item => item?.id === offset + i + 1);
          const item = matches[0];
          return matches.length === 1 && !item.error && Object.hasOwn(item, "result")
            ? { name, value: item.result } : { name, failure: "invalid_rpc_response" };
        }));
      } catch (error) {
        results.push(...group.map(([name]) => ({ name, failure: failureFor(error) })));
      }
    }
    const failures = Object.fromEntries(results.filter(x => x.failure).map(x => [x.name, x.failure]));
    if (Object.keys(failures).length) return { healthy: false, failures, ...(retryAfterMs ? { retryAfterMs } : {}), ...(rateLimit ? { rateLimit } : {}) };
    const [chain, code, decimals, finalized] = results.map(x => x.value);
    const validCode = typeof code === "string" && /^0x(?:[0-9a-f]{2})+$/i.test(code);
    const validDecimals = typeof decimals === "string" && /^0x[0-9a-f]+$/i.test(decimals) && BigInt(decimals) === 6n;
    const validFinality = typeof finalized?.number === "string" && /^0x[0-9a-f]+$/i.test(finalized.number)
      && BigInt(finalized.number) > 0n && typeof finalized?.hash === "string" && /^0x[0-9a-f]{64}$/i.test(finalized.hash);
    const timestamp = typeof finalized?.timestamp === "string" && /^0x[0-9a-f]+$/i.test(finalized.timestamp)
      ? BigInt(finalized.timestamp) : null;
    const age = timestamp === null ? null : BigInt(Math.floor(Date.now() / 1000)) - timestamp;
    // Base finality normally lags the latest block. A stalled or future-dated
    // finalized head must not be counted as a healthy settlement provider.
    const freshFinality = age !== null && age >= -60n && age <= 1800n;
    const validChain = typeof chain === "string" && /^0x[0-9a-f]+$/i.test(chain) && BigInt(chain) === 8453n;
    return { healthy: validChain && validCode && validDecimals && validFinality && freshFinality,
      failures: { ...Object.fromEntries(Object.entries({ chain: validChain, code: validCode, decimals: validDecimals, finality: validFinality }).filter(([, ok]) => !ok).map(([name]) => [name, "unexpected_result"])),
        ...(!freshFinality ? { finality: "stale_or_invalid_timestamp" } : {}) } };
  } catch { return { healthy: false, failures: { validation: "invalid_result" } }; }
}

async function readControl(db) {
  if (!db?.prepare) return null;
  try {
    return await db.prepare(
      "SELECT payment_mode, payments_paused, chain_id, token_address, token_decimals, updated_at FROM ajopeso_payment_control WHERE id = 1",
    ).first();
  } catch { return null; }
}

async function routerSchemaReady(db) {
  try { await db.prepare("SELECT payment_method, router_address, router_runtime_sha256 FROM ajopeso_orders LIMIT 0").all(); return true; }
  catch { return false; }
}

async function recipientProofSchemaReady(db) {
  try {
    await db.prepare("SELECT recipient_proof_sha256, recipient_verified_at, recipient_verified_address FROM ajopeso_merchants LIMIT 0").all();
    const index = await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='ajopeso_recipient_proof_unique'").first();
    return Boolean(index);
  }
  catch { return false; }
}

async function migrateRecipientProof(request, env, db) {
  await authenticateOperations(request, env);
  const body = await readJson(request);
  if (Object.keys(body).length !== 1 || body.confirm !== "MIGRAR TITULARIDAD") fail(400, "migration_confirmation_required");
  const control = await readControl(db);
  if (!controlMatchesNetwork(control) || Number(control.payments_paused) !== 1) fail(409, "pause_intake_before_migration");
  const columns = new Set((await db.prepare("PRAGMA table_info(ajopeso_merchants)").all()).results.map(row => row.name));
  if (!columns.has("id")) fail(503, "merchant_schema_unavailable");
  const missing = ["recipient_proof_sha256", "recipient_verified_at", "recipient_verified_address"].filter(name => !columns.has(name));
  try {
    await db.batch([...missing.map(name => db.prepare(`ALTER TABLE ajopeso_merchants ADD COLUMN ${name} TEXT`)),
      db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS ajopeso_recipient_proof_unique ON ajopeso_merchants(recipient_proof_sha256) WHERE recipient_proof_sha256 IS NOT NULL")]);
  } catch { fail(503, "recipient_proof_migration_failed"); }
  if (!await recipientProofSchemaReady(db)) fail(503, "recipient_proof_migration_failed");
  return json({ ok: true, recipientProofSchemaReady: true, changed: missing.length > 0 });
}

async function migrateRouterSchema(request, env, db) {
  await authenticateOperations(request, env);
  const body = await readJson(request);
  if (Object.keys(body).length !== 1 || body.confirm !== "MIGRAR FACTURAS") fail(400, "migration_confirmation_required");
  const control = await readControl(db);
  if (!controlMatchesNetwork(control) || Number(control.payments_paused) !== 1) fail(409, "pause_intake_before_migration");
  const columns = new Set((await db.prepare("PRAGMA table_info(ajopeso_orders)").all()).results.map(row => row.name));
  if (!columns.has("id")) fail(503, "order_schema_unavailable");
  const definitions = [
    ["payment_method", "TEXT NOT NULL DEFAULT 'direct' CHECK (payment_method IN ('direct', 'base-invoice-router'))"],
    ["router_address", "TEXT"], ["router_runtime_sha256", "TEXT"],
  ];
  const missing = definitions.filter(([name]) => !columns.has(name));
  if (missing.length) {
    try { await db.batch(missing.map(([name, definition]) => db.prepare(`ALTER TABLE ajopeso_orders ADD COLUMN ${name} ${definition}`))); }
    catch { if (!await routerSchemaReady(db)) fail(503, "order_schema_migration_failed"); }
  }
  if (!await routerSchemaReady(db)) fail(503, "order_schema_migration_failed");
  return json({ ok: true, orderSchemaReady: true, changed: missing.length > 0 });
}

function controlMatchesNetwork(row) {
  return (row?.payment_mode === "production")
    && [0, 1].includes(Number(row?.payments_paused))
    && Number(row?.chain_id) === CHAIN_ID
    && String(row?.token_address || "").toLowerCase() === TOKEN
    && Number(row?.token_decimals) === TOKEN_DECIMALS;
}

async function readRpcChecks(urls, db, fetchImpl) {
  if (!urls) return [];
  if (fetchImpl !== fetch) return Promise.all(urls.map(url => rpcHealth(url, fetchImpl)));
  const checks = [];
  for (const [index, url] of urls.entries()) {
    checks.push(await sharedRpcHealth(db, await digest("ajolopeso-rpc-health-v3\n" + url), async () => {
      if (index > 0) await new Promise(resolve => setTimeout(resolve, 1200));
      return checkRpcHealth(url, fetchImpl);
    }));
  }
  return checks;
}

// Keep every downstream settlement verifier on exactly two independent RPCs.
// A third provider is opt-in and never substitutes for transaction agreement.
async function settlementRpcUrls(env, fetchImpl = fetch) {
  const urls = rpcUrls(env);
  if (!urls || urls.length === 2) return urls;
  return selectHealthyRpcPair(urls, await readRpcChecks(urls, env.AJOLPESO_PAYMENT_DB, fetchImpl));
}

async function productionReady(env, fetchImpl = fetch) {
  const db = env.AJOLPESO_PAYMENT_DB;
  const control = await readControl(db);
  const orderSchemaReady = await routerSchemaReady(db);
  const recipientSchemaReady = await recipientProofSchemaReady(db);
  const pilotReady = await pilotSchemaReady(db);
  const urls = rpcUrls(env);
  const secretsReady = typeof env.OPERATIONS_BEARER_TOKEN === "string" && env.OPERATIONS_BEARER_TOKEN.length >= 32
    && typeof env.CUSTOMER_TOKEN_HMAC_SECRET === "string" && env.CUSTOMER_TOKEN_HMAC_SECRET.length >= 32
    && typeof env.RATE_LIMIT_HMAC_SECRET === "string" && env.RATE_LIMIT_HMAC_SECRET.length >= 32;
  let backupKeyReady = false;
  try { decodeBackupKey(env.BACKUP_ENCRYPTION_KEY); backupKeyReady = true; } catch {}
  const backupReady = backupKeyReady && Boolean(env.AJOLPESO_PAYMENT_BACKUPS?.put && env.AJOLPESO_PAYMENT_BACKUPS?.list);
  const confirmationsReady = typeof env.MIN_CONFIRMATIONS === "string" && /^\d+$/.test(env.MIN_CONFIRMATIONS) && Number(env.MIN_CONFIRMATIONS) >= 2;
  // Share live probes across isolates. Test transports remain isolated.
  const rpcChecks = await readRpcChecks(urls, db, fetchImpl);
  const healthyPair = selectHealthyRpcPair(urls, rpcChecks);
  const ready = Boolean(db && pilotReady && recipientSchemaReady && (orderSchemaReady || env.BASE_INVOICE_ROUTER_ENABLED !== "true") && controlMatchesNetwork(control) && healthyPair && secretsReady && backupReady && confirmationsReady);
  const configuredToAccept = env.PAYMENT_MODE === "production" && env.PRODUCTION_PAYMENTS_ENABLED === "true";
  return {
    ready,
    control,
    orderSchemaReady,
    recipientProofSchemaReady: recipientSchemaReady,
    pilotReady,
    urls,
    secretsReady,
    backupReady,
    confirmationsReady,
    rpcChecks,
    paymentIntakeOpen: ready && configuredToAccept && Number(control?.payments_paused) === 0,
  };
}

async function authenticateOperations(request, env) {
  const expected = env.OPERATIONS_BEARER_TOKEN;
  if (typeof expected !== "string" || expected.length < 32) fail(503, "operations_auth_unavailable");
  if (!equalSecret(bearer(request), expected)) fail(401, "invalid_operations_credentials");
}

async function authenticateMerchant(request, db) {
  const key = bearer(request);
  const apiKeyHash = await digest(key);
  const row = await db.prepare(
    "SELECT * FROM ajopeso_merchants WHERE api_key_sha256 = ?",
  ).bind(apiKeyHash).first();
  let merchant = row ? {...row,role:"owner"} : null;
  if (!merchant) {
    const staff = await db.prepare("SELECT m.*,s.id AS staff_id,s.role FROM ajopeso_merchant_staff s JOIN ajopeso_merchants m ON m.id=s.merchant_id WHERE s.api_key_sha256=? AND s.revoked_at IS NULL")
      .bind(apiKeyHash).first();
    if (!staff) fail(401, "invalid_merchant_credentials");
    merchant=staff;
  }
  if (merchant.disabled_at) fail(403, "merchant_disabled");
  if (!staffMayAccess(merchant.role,request.method,new URL(request.url).pathname)) fail(403,"staff_permission_denied");
  return { ...merchant, allowedOrigins: jsonArray(merchant.allowed_origins) };
}

async function newMerchant(request, env, db) {
  await authenticateOperations(request, env);
  await enforceRateLimit(db, "operations:merchant-create", 20, 3600);
  const body = await readJson(request);
  if (Object.keys(body).some((key) => !["name", "recipient", "allowedOrigins"].includes(key))) fail(400, "unexpected_merchant_field");
  if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 120) fail(400, "invalid_merchant_name");
  const recipient = normalizeAddress(body.recipient);
  if (/^0x0{40}$/i.test(recipient)) fail(400, "invalid_recipient");
  const allowedOrigins = body.allowedOrigins ?? [];
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length > 20 || allowedOrigins.some((origin) => {
    if (typeof origin !== "string") return true;
    try { const parsed = new URL(origin); return parsed.protocol !== "https:" || parsed.origin !== origin; } catch { return true; }
  })) fail(400, "invalid_allowed_origins");
  const id = crypto.randomUUID();
  const apiKey = randomToken();
  const apiKeyHash = await digest(apiKey);
  const timestamp = new Date().toISOString();
  const results = await db.batch([
    db.prepare(
    "INSERT INTO ajopeso_merchants (id, name, api_key_sha256, chain_id, token_address, token_symbol, token_decimals, recipient, allowed_origins, created_at) VALUES (?, ?, ?, ?, ?, 'USDC', ?, ?, ?, ?)",
    ).bind(id, body.name.trim(), apiKeyHash, CHAIN_ID, TOKEN, TOKEN_DECIMALS, recipient, JSON.stringify(allowedOrigins), timestamp),
    db.prepare(
      "INSERT INTO ajopeso_merchant_audit (id, merchant_id, action, created_at) SELECT ?, id, 'created', ? FROM ajopeso_merchants WHERE id = ?",
    ).bind(crypto.randomUUID(), timestamp, id),
  ]);
  if (Number(results?.[0]?.meta?.changes || 0) !== 1 || Number(results?.[1]?.meta?.changes || 0) !== 1) fail(503, "merchant_storage_unavailable");
  return json({ merchant: { id, name: body.name.trim(), chainId: CHAIN_ID, tokenAddress: TOKEN_CHECKSUM, tokenSymbol: "USDC", tokenDecimals: TOKEN_DECIMALS, recipient, allowedOrigins }, apiKey, keyShownOnce: true }, 201);
}

async function verifyMerchantRecipient(request, env, db, merchantId) {
  await authenticateOperations(request, env);
  await enforceRateLimit(db, "operations:recipient-proof", 30, 3600);
  if (!UUID.test(merchantId)) fail(400, "invalid_merchant_id");
  const proof = await readJson(request);
  if (!proof || Object.keys(proof).some(key => !["issuedAt", "signature"].includes(key))) fail(400, "invalid_recipient_proof");
  const merchant = await db.prepare("SELECT * FROM ajopeso_merchants WHERE id=? AND disabled_at IS NULL").bind(merchantId).first();
  if (!merchant) fail(404, "merchant_not_found");
  const message = await verifyRecipientSignature({ name: merchant.name, chainId: Number(merchant.chain_id),
    tokenAddress: merchant.token_address, recipient: merchant.recipient, origins: jsonArray(merchant.allowed_origins) }, proof);
  if (!message) fail(422, "invalid_recipient_proof");
  const hash = await digest(message), timestamp = new Date().toISOString();
  const result = await db.prepare(`UPDATE ajopeso_merchants SET recipient_proof_sha256=?,recipient_verified_at=?,recipient_verified_address=?
    WHERE id=? AND recipient=? AND name=? AND chain_id=? AND token_address=? AND allowed_origins=? AND disabled_at IS NULL`)
    .bind(hash, timestamp, merchant.recipient.toLowerCase(), merchant.id, merchant.recipient, merchant.name,
      merchant.chain_id, merchant.token_address, merchant.allowed_origins).run();
  if (Number(result.meta?.changes || 0) !== 1) fail(409, "merchant_configuration_changed");
  return json({ merchantId, recipient: merchant.recipient, verifiedAt: timestamp, messageSha256: hash });
}

async function manageMerchantCredential(request, env, db, merchantId, action) {
  await authenticateOperations(request, env);
  await enforceRateLimit(db, "operations:merchant-credentials", 30, 3600);
  if (!UUID.test(merchantId)) fail(400, "invalid_merchant_id");
  const timestamp = new Date().toISOString();
  if (action === "rotate") {
    const apiKey = randomToken();
    const hash = await digest(apiKey);
    const results = await db.batch([
      db.prepare("UPDATE ajopeso_merchants SET api_key_sha256 = ? WHERE id = ? AND disabled_at IS NULL").bind(hash, merchantId),
      db.prepare("INSERT INTO ajopeso_merchant_audit (id, merchant_id, action, created_at) SELECT ?, id, 'api_key_rotated', ? FROM ajopeso_merchants WHERE id = ? AND api_key_sha256 = ? AND disabled_at IS NULL").bind(crypto.randomUUID(), timestamp, merchantId, hash),
    ]);
    if (Number(results?.[0]?.meta?.changes || 0) !== 1) fail(404, "active_merchant_not_found");
    if (Number(results?.[1]?.meta?.changes || 0) !== 1) fail(503, "merchant_audit_unavailable");
    return json({ merchantId, apiKey, keyShownOnce: true, previousKeyRevoked: true });
  }
  const results = await db.batch([
    db.prepare("UPDATE ajopeso_merchants SET disabled_at = ? WHERE id = ? AND disabled_at IS NULL").bind(timestamp, merchantId),
    db.prepare("INSERT INTO ajopeso_merchant_audit (id, merchant_id, action, created_at) SELECT ?, id, 'disabled', ? FROM ajopeso_merchants WHERE id = ? AND disabled_at = ?").bind(crypto.randomUUID(), timestamp, merchantId, timestamp),
  ]);
  if (Number(results?.[0]?.meta?.changes || 0) !== 1) fail(404, "active_merchant_not_found");
  if (Number(results?.[1]?.meta?.changes || 0) !== 1) fail(503, "merchant_audit_unavailable");
  return json({ merchantId, disabled: true, disabledAt: timestamp });
}

async function setPause(request, env, db, fetchImpl) {
  await authenticateOperations(request, env);
  await enforceRateLimit(db, "operations:payment-control", 15, 3600);
  const body = await readJson(request);
  if (typeof body.paused !== "boolean" || Object.keys(body).length !== 1) fail(400, "paused_boolean_required");
  if (!body.paused) {
    if (env.PAYMENT_MODE !== "production" || env.PRODUCTION_PAYMENTS_ENABLED !== "true") fail(503, "production_intake_not_enabled");
    const readiness = await productionReady(env, fetchImpl);
    if (!readiness.ready) fail(503, "production_readiness_failed");
  }
  const timestamp = new Date().toISOString();
  const statements = [
    db.prepare(
    "UPDATE ajopeso_payment_control SET payments_paused = ?, updated_at = ? WHERE id = 1 AND payment_mode = 'production' AND chain_id = 8453 AND lower(token_address) = ? AND token_decimals = 6",
    ).bind(body.paused ? 1 : 0, timestamp, TOKEN),
    db.prepare(
      "INSERT INTO ajopeso_payment_control_audit (id, paused, actor, created_at) SELECT ?, ?, 'operations-bearer', ? WHERE EXISTS (SELECT 1 FROM ajopeso_payment_control WHERE id = 1 AND payments_paused = ? AND updated_at = ?)",
    ).bind(crypto.randomUUID(), body.paused ? 1 : 0, timestamp, body.paused ? 1 : 0, timestamp),
  ];
  // A global control change also closes every scoped pilot. Older schemas have
  // no pilot grants to revoke, so emergency pause remains available there.
  const pilotTable = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ajopeso_pilot_orders'").first();
  if (pilotTable) statements.push(db.prepare(
    "UPDATE ajopeso_pilot_orders SET revoked_at = ? WHERE revoked_at IS NULL",
  ).bind(timestamp));
  const results = await db.batch(statements);
  if (Number(results?.[0]?.meta?.changes || 0) !== 1 || Number(results?.[1]?.meta?.changes || 0) !== 1) fail(503, "payment_control_unavailable");
  return json({ ok: true, paused: body.paused });
}

async function createOrder(request, env, db, pilotMerchant = null) {
  const control = await readControl(db);
  if (!controlMatchesNetwork(control)) fail(503, "payment_control_unavailable");
  if (Number(control.payments_paused) !== (pilotMerchant ? 1 : 0) || env.PAYMENT_MODE !== "production" || env.PRODUCTION_PAYMENTS_ENABLED !== "true") {
    fail(503, "payments_paused");
  }
  const merchant = pilotMerchant || await authenticateMerchant(request, db);
  if (!merchant.recipient_verified_at || merchant.recipient_verified_address?.toLowerCase() !== merchant.recipient.toLowerCase()) {
    fail(503, "merchant_recipient_unverified");
  }
  await enforceRateLimit(db, `merchant:${merchant.id}:create-order`, 30);
  const idempotencyKey = request.headers.get("idempotency-key") || "";
  if (!IDEMPOTENCY.test(idempotencyKey)) fail(400, "valid_idempotency_key_required");
  if (!pilotMerchant && idempotencyKey.startsWith("pilot:")) fail(400, "reserved_idempotency_key");
  const body = await readJson(request);
  if (Object.keys(body).some((key) => !["amountAtomic", "expectedPayer", "ttlSeconds", "paymentMethod", "description"].includes(key))) fail(400, "unexpected_order_field");
  const description = normalizeOrderDescription(body.description);
  if (description === undefined) fail(400, "invalid_order_description");
  if (typeof body.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(body.amountAtomic)) fail(400, "amount_atomic_must_be_positive_decimal");
  const amount = BigInt(body.amountAtomic);
  if (amount <= 0n || amount > UINT256_MAX) fail(400, "amount_atomic_out_of_range");
  const expectedPayer = body.expectedPayer == null ? null : normalizeAddress(body.expectedPayer);
  if (expectedPayer === merchant.recipient.toLowerCase()) fail(400, "payer_must_differ_from_recipient");
  const paymentMethod = body.paymentMethod ?? "direct";
  if (!["direct", "base-invoice-router"].includes(paymentMethod)) fail(400, "invalid_payment_method");
  const router = paymentMethod === "base-invoice-router" ? configuredRouter(env, merchant.recipient) : null;
  if (paymentMethod === "base-invoice-router" && (!router || !expectedPayer || amount > 1000000000000n)) fail(400, "router_order_not_available");
  if (router && !routerScanConfig(env)) fail(503, "router_reconciliation_not_configured");
  if (router && !await routerScanReady(db, env)) fail(503, "router_reconciliation_not_ready");
  const schemaReady = await routerSchemaReady(db);
  if (router && !schemaReady) fail(503, "router_schema_migration_required");
  const ttlSeconds = body.ttlSeconds === undefined ? 900 : body.ttlSeconds;
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 86400) fail(400, "ttl_seconds_out_of_range");
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  const id = crypto.randomUUID();
  const nonceBytes = crypto.getRandomValues(new Uint8Array(32));
  const orderNonce = BigInt(`0x${hex(nonceBytes)}`).toString();
  const orderHash = `0x${await digest(JSON.stringify({ merchantId: merchant.id, id, chainId: CHAIN_ID, tokenAddress: TOKEN, recipient: merchant.recipient, amountAtomic: amount.toString(), orderNonce, expectedPayer, expiresAt, merchantName: merchant.name, description }))}`;
  const customerToken = await hmac(env.CUSTOMER_TOKEN_HMAC_SECRET, `ajolopeso-public-order-v1\n${merchant.id}\n${idempotencyKey}`);
  const customerTokenHash = await digest(customerToken);
  const requestDigest = await digest(JSON.stringify({ amountAtomic: amount.toString(), expectedPayer, ttlSeconds, chainId: CHAIN_ID, tokenAddress: TOKEN, tokenSymbol: "USDC", tokenDecimals: TOKEN_DECIMALS, recipient: merchant.recipient, ...(description !== null ? { description } : {}), ...(router ? { paymentMethod, router } : {}) }));
  if (router) {
    const urls = await settlementRpcUrls(env, env.FETCH || fetch);
    if (!urls) fail(503, "production_rpc_unavailable");
    try { await inspectRouterInvoice({ order: { chainId: CHAIN_ID, tokenAddress: TOKEN, recipient: merchant.recipient,
      amountAtomic: amount.toString(), expectedPayer, expiresAt, orderHash }, config: router, urls, fetchImpl: env.FETCH || fetch }); }
    catch { fail(503, "router_state_unavailable"); }
  }
  let inserted;
  try {
    const insertOrder = schemaReady ? db.prepare(
      "INSERT INTO ajopeso_orders (id, merchant_id, status, chain_id, token_address, recipient, amount_atomic, order_nonce, order_hash, expected_payer, customer_token_sha256, idempotency_key, request_digest, expires_at, created_at, payment_method, router_address, router_runtime_sha256) SELECT ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ajopeso_payment_control WHERE id = 1 AND payments_paused = ? AND (? = 0 OR updated_at = ?)) ON CONFLICT (merchant_id, idempotency_key) DO NOTHING",
    ).bind(id, merchant.id, CHAIN_ID, TOKEN, merchant.recipient, amount.toString(), orderNonce, orderHash, expectedPayer, customerTokenHash, idempotencyKey, requestDigest, expiresAt, createdAt, paymentMethod, router?.address || null, router?.runtimeSha256 || null, pilotMerchant ? 1 : 0, pilotMerchant ? 1 : 0, control.updated_at)
      : db.prepare("INSERT INTO ajopeso_orders (id, merchant_id, status, chain_id, token_address, recipient, amount_atomic, order_nonce, order_hash, expected_payer, customer_token_sha256, idempotency_key, request_digest, expires_at, created_at) SELECT ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ajopeso_payment_control WHERE id = 1 AND payments_paused = ? AND (? = 0 OR updated_at = ?)) ON CONFLICT (merchant_id, idempotency_key) DO NOTHING")
        .bind(id, merchant.id, CHAIN_ID, TOKEN, merchant.recipient, amount.toString(), orderNonce, orderHash, expectedPayer, customerTokenHash, idempotencyKey, requestDigest, expiresAt, createdAt, pilotMerchant ? 1 : 0, pilotMerchant ? 1 : 0, control.updated_at);
    const insertEvent = db.prepare(
      "INSERT OR IGNORE INTO ajopeso_payment_events (id, order_id, event_type, created_at) SELECT ?, ?, 'order.created', ? WHERE EXISTS (SELECT 1 FROM ajopeso_orders WHERE id = ?)",
    ).bind(crypto.randomUUID(), id, createdAt, id);
    await initializeOrderContext(db);
    await initializeRefunds(db);
    const insertContext = db.prepare("INSERT OR IGNORE INTO ajopeso_order_context (order_id, merchant_name, description) SELECT id, ?, ? FROM ajopeso_orders WHERE id = ?").bind(merchant.name, description, id);
    const statements = [insertOrder, insertEvent, insertContext];
    if (pilotMerchant) statements.push(db.prepare(
      "INSERT INTO ajopeso_pilot_orders (order_id, expires_at, created_at) SELECT id, expires_at, created_at FROM ajopeso_orders WHERE id = ?",
    ).bind(id));
    const results = await db.batch(statements);
    inserted = results[0];
  } catch { fail(503, "order_storage_unavailable"); }
  const replayed = Number(inserted?.meta?.changes || 0) !== 1;
  let row = replayed
    ? await db.prepare("SELECT o.*, c.merchant_name, c.description AS order_description, r.status AS refund_status, r.transaction_hash AS refund_transaction_hash FROM ajopeso_orders o LEFT JOIN ajopeso_order_context c ON c.order_id = o.id LEFT JOIN ajopeso_refund_requests r ON r.order_id = o.id WHERE o.merchant_id = ? AND o.idempotency_key = ?").bind(merchant.id, idempotencyKey).first()
    : await db.prepare("SELECT o.*, c.merchant_name, c.description AS order_description, r.status AS refund_status, r.transaction_hash AS refund_transaction_hash FROM ajopeso_orders o LEFT JOIN ajopeso_order_context c ON c.order_id = o.id LEFT JOIN ajopeso_refund_requests r ON r.order_id = o.id WHERE o.id = ?").bind(id).first();
  const order = mappedOrder(row, merchant.allowedOrigins);
  if (!order) fail(503, "order_storage_unavailable");
  if (!order.merchantName) order.merchantName = merchant.name;
  if (pilotMerchant && !await pilotOrderAllowed(db, order.id)) fail(409, "pilot_order_closed");
  if (order.requestDigest !== requestDigest) fail(409, "idempotency_key_reused_with_different_order");
  if (order.customerTokenHash !== customerTokenHash) fail(409, "idempotency_replay_after_key_rotation");
  let managerRegistration = null;
  if (router && order.status === "pending" && Date.parse(order.expiresAt) > Date.now()) {
    const pinned = orderRouter(env, order);
    try {
      const state = await inspectRouterInvoice({ order, config: pinned, urls: await settlementRpcUrls(env, env.FETCH || fetch), fetchImpl: env.FETCH || fetch });
      if (state.state === "awaiting_registration") managerRegistration = routerCalls(order, pinned).create;
    } catch { fail(503, "router_state_unavailable"); }
  }
  return json({ ...publicOrder(order), customerToken, replayed, ...(managerRegistration ? { managerRegistration } : {}) }, replayed ? 200 : 201);
}

async function pilotOrderAllowed(db, id) {
  try {
    const row = await db.prepare("SELECT order_id FROM ajopeso_pilot_orders WHERE order_id = ? AND revoked_at IS NULL AND expires_at > ?")
      .bind(id, new Date().toISOString()).first();
    return Boolean(row);
  } catch { return false; }
}

async function pilotSchemaReady(db) {
  try { await db.prepare("SELECT order_id, expires_at, revoked_at FROM ajopeso_pilot_orders LIMIT 0").all(); return true; }
  catch { return false; }
}

async function pilotCheckoutPaused(db, id, globallyOpen) {
  try {
    const row = await db.prepare("SELECT expires_at, revoked_at FROM ajopeso_pilot_orders WHERE order_id = ?").bind(id).first();
    if (!row) return !globallyOpen;
    return Boolean(row.revoked_at) || Date.parse(row.expires_at) <= Date.now() || !Number.isFinite(Date.parse(row.expires_at)) ? true : false;
  } catch { return true; }
}

async function createPilotOrder(request, env, db, fetchImpl) {
  await authenticateOperations(request, env);
  await enforceRateLimit(db, "operations:pilot-create", 10, 3600);
  if (!await pilotSchemaReady(db)) fail(503, "pilot_schema_migration_required");
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(k => !["merchantId", "expectedPayer", "requestId"].includes(k)) ||
      !UUID.test(body.merchantId || "") || !UUID.test(body.requestId || "")) fail(400, "invalid_pilot_request");
  const payer = normalizeAddress(body.expectedPayer);
  if (/^0x0{40}$/i.test(payer)) fail(400, "invalid_pilot_payer");
  const ready = await productionReady(env, fetchImpl);
  if (!ready.ready || Number(ready.control?.payments_paused) !== 1 || env.PAYMENT_MODE !== "production" ||
      env.PRODUCTION_PAYMENTS_ENABLED !== "true") fail(503, "pilot_requires_ready_paused_service");
  const merchant = await db.prepare("SELECT * FROM ajopeso_merchants WHERE id = ?")
    .bind(body.merchantId).first();
  if (!merchant || merchant.disabled_at || Number(merchant.chain_id) !== CHAIN_ID ||
      String(merchant.token_address).toLowerCase() !== TOKEN || Number(merchant.token_decimals) !== TOKEN_DECIMALS) fail(404, "pilot_merchant_unavailable");
  const internal = new Request(request.url, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": `pilot:${body.requestId}` },
    body: JSON.stringify({ amountAtomic: "10000", expectedPayer: payer, ttlSeconds: 3600 }) });
  return createOrder(internal, env, db, { ...merchant, allowedOrigins: jsonArray(merchant.allowed_origins) });
}

async function listOrders(request, merchant, db) {
  await initializeOrderContext(db);
  await initializeRefunds(db);
  await enforceRateLimit(db, `merchant:${merchant.id}:list-orders`, 120);
  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit") || "100";
  const rawOffset = url.searchParams.get("offset") || "0";
  if (!/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset)) fail(400, "invalid_pagination");
  const limit = Number(rawLimit), offset = Number(rawOffset);
  if (limit < 1 || limit > 100 || offset > 100000) fail(400, "pagination_out_of_range");
  const filter = orderFilter(url, merchant.id);
  const result = await db.prepare(
    `SELECT *, (SELECT merchant_name FROM ajopeso_order_context WHERE order_id=ajopeso_orders.id) AS merchant_name, (SELECT description FROM ajopeso_order_context WHERE order_id=ajopeso_orders.id) AS order_description, (SELECT status FROM ajopeso_refund_requests WHERE order_id=ajopeso_orders.id) AS refund_status, (SELECT transaction_hash FROM ajopeso_refund_requests WHERE order_id=ajopeso_orders.id) AS refund_transaction_hash FROM ajopeso_orders WHERE ${filter.sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
  ).bind(...filter.values, limit, offset).all();
  const count = await db.prepare(`SELECT COUNT(*) AS total FROM ajopeso_orders WHERE ${filter.sql}`).bind(...filter.values).first();
  const orders = (result.results || []).map((row) => publicOrder(mappedOrder(row, merchant.allowedOrigins)));
  const total = Number(count?.total || 0);
  return json({ orders, total, limit, offset, nextOffset: offset + orders.length < total ? offset + orders.length : null });
}

function orderFilter(url, merchantId) {
  const clauses = ["merchant_id = ?"];
  const values = [merchantId];
  const status = url.searchParams.get("status");
  if (status !== null) {
    if (!["pending", "confirmed", "cancelled", "expired"].includes(status)) fail(400, "invalid_order_status_filter");
    if (status === "pending") { clauses.push("status = 'pending' AND expires_at > ?"); values.push(new Date().toISOString()); }
    else if (status === "expired") { clauses.push("(status = 'expired' OR (status = 'pending' AND expires_at <= ?))"); values.push(new Date().toISOString()); }
    else { clauses.push("status = ?"); values.push(status); }
  }
  const paymentState = url.searchParams.get("paymentState");
  if (paymentState !== null) {
    const refund = value => "EXISTS (SELECT 1 FROM ajopeso_refund_requests r WHERE r.order_id=ajopeso_orders.id AND r.status='" + value + "')";
    const conditions = {
      pending: "status='pending' AND submitted_transaction_hash IS NULL AND expires_at > ?",
      in_review: "status='pending' AND submitted_transaction_hash IS NOT NULL",
      expired: "(status='expired' OR (status='pending' AND submitted_transaction_hash IS NULL AND expires_at <= ?))",
      cancelled: "status='cancelled'",
      confirmed: "status='confirmed' AND NOT " + refund("requested") + " AND NOT " + refund("confirmed"),
      refund_requested: "status='confirmed' AND " + refund("requested"),
      refunded: "status='confirmed' AND " + refund("confirmed"),
    };
    if (!Object.hasOwn(conditions, paymentState)) fail(400, "invalid_payment_state_filter");
    clauses.push("(" + conditions[paymentState] + ")");
    if (paymentState === "pending" || paymentState === "expired") values.push(new Date().toISOString());
  }
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  for (const [name, value, operator] of [["from", from, ">="], ["to", to, "<"]]) {
    if (value === null) continue;
    const parsed = Date.parse(value);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) || !Number.isFinite(parsed)) fail(400, `invalid_${name}_timestamp`);
    clauses.push(`created_at ${operator} ?`);
    values.push(new Date(parsed).toISOString());
  }
  const query = url.searchParams.get("q");
  if (query !== null) {
    if (!UUID.test(query) && !TX_HASH.test(query)) fail(400, "invalid_order_search");
    const normalized = query.toLowerCase();
    clauses.push("(lower(id) = ? OR lower(transaction_hash) = ? OR lower(submitted_transaction_hash) = ?)");
    values.push(normalized, normalized, normalized);
  }
  return { sql: clauses.join(" AND "), values };
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r =+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

async function exportOrders(request, merchant, db, format = "csv") {
  await initializeOrderContext(db);
  await initializeRefunds(db);
  await enforceRateLimit(db, `merchant:${merchant.id}:export-orders`, 10);
  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit") || "5000";
  if (!/^\d+$/.test(rawLimit)) fail(400, "invalid_export_limit");
  const limit = Number(rawLimit);
  if (limit < 1 || limit > 5000) fail(400, "export_limit_out_of_range");
  const filter = orderFilter(url, merchant.id);
  const result = await db.prepare(
    `SELECT *, (SELECT merchant_name FROM ajopeso_order_context WHERE order_id=ajopeso_orders.id) AS merchant_name, (SELECT description FROM ajopeso_order_context WHERE order_id=ajopeso_orders.id) AS order_description, (SELECT status FROM ajopeso_refund_requests WHERE order_id=ajopeso_orders.id) AS refund_status, (SELECT transaction_hash FROM ajopeso_refund_requests WHERE order_id=ajopeso_orders.id) AS refund_transaction_hash FROM ajopeso_orders WHERE ${filter.sql} ORDER BY created_at ASC, id ASC LIMIT ?`,
  ).bind(...filter.values, limit + 1).all();
  const rows = result.results || [];
  const truncated = rows.length > limit;
  if (format === "json") return json({ orders: rows.slice(0, limit).map(row => ({
    ...publicOrder(mappedOrder(row)), payer: row.payer_address || null,
    confirmedAt: row.confirmed_at || null,
  })), truncated });
  const columns = ["order_id", "status", "chain_id", "token_address", "token_symbol", "amount_atomic", "recipient", "payer", "transaction_hash", "submitted_transaction_hash", "confirmed_block", "created_at", "expires_at", "confirmed_at", "payment_state", "refund_transaction_hash"];
  const lines = [columns.join(",")];
  for (const row of rows.slice(0, limit)) {
    const order = { ...mappedOrder(row), ...publicOrder(mappedOrder(row)) };
    lines.push([
      order.id, order.status, order.chainId, order.tokenAddress, order.tokenSymbol, order.amountAtomic,
      order.recipient, order.payer, order.transactionHash, order.submittedTransactionHash,
      order.confirmedBlock, order.createdAt, order.expiresAt, row.confirmed_at, order.paymentState, order.refundTransactionHash,
    ].map(csvCell).join(","));
  }
  const headers = new Headers({
    "content-type": "text/csv; charset=utf-8",
    "cache-control": "no-store",
    "content-disposition": 'attachment; filename="ajolopeso-orders.csv"',
    "x-export-truncated": String(truncated),
  });
  return new Response(`${lines.join("\r\n")}\r\n`, { status: 200, headers });
}

async function publicOrderAccess(id, request, db) {
  const tokenMatch = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get("authorization") || "");
  if (!tokenMatch) fail(401, "missing_or_invalid_bearer_token");
  await initializeOrderContext(db);
  await initializeRefunds(db);
  const row = await db.prepare(
    "SELECT o.*, m.allowed_origins, COALESCE(c.merchant_name, m.name) AS merchant_name, c.description AS order_description, r.status AS refund_status, r.transaction_hash AS refund_transaction_hash FROM ajopeso_orders o JOIN ajopeso_merchants m ON m.id = o.merchant_id LEFT JOIN ajopeso_order_context c ON c.order_id = o.id LEFT JOIN ajopeso_refund_requests r ON r.order_id = o.id WHERE o.id = ? AND o.customer_token_sha256 = ?",
  ).bind(id, await digest(tokenMatch[1])).first();
  if (!row) fail(404, "order_not_found");
  await enforceRateLimit(db, `public-order:${id}`, 60);
  return mappedOrder(row, jsonArray(row.allowed_origins));
}

async function submitAndVerify(id, request, env, db, fetchImpl, ctx) {
  await initializeRefunds(db);
  const order = await publicOrderAccess(id, request, db);
  if (order.status !== "pending") fail(409, `order_${order.status}`);
  if (Date.parse(order.expiresAt) <= Date.now() && !order.submittedTransactionHash) fail(409, "order_expired");
  const body = await readJson(request);
  if (typeof body.transactionHash !== "string" || !TX_HASH.test(body.transactionHash)
    || typeof body.payerAuthorization !== "string" || !/^0x[0-9a-f]{130}$/i.test(body.payerAuthorization)
    || Object.keys(body).length !== 2) fail(400, "transaction_and_payer_authorization_required");
  const txHash = body.transactionHash.toLowerCase();
  if (order.submittedTransactionHash && order.submittedTransactionHash !== txHash) fail(409, "different_transaction_already_submitted");
  const endpoints = await settlementRpcUrls(env, fetchImpl);
  if (!endpoints) fail(503, "production_rpc_unavailable");
  let result;
  try {
    const verify = order.paymentMethod === "base-invoice-router" ? verifyRouterPayment : verifyAjopBaseUsdcPayment;
    result = await verify({
        payerAuthorization: body.payerAuthorization,
      ...(order.paymentMethod === "base-invoice-router" ? { order, config: orderRouter(env, order), urls: endpoints } : {}),
      rpcUrl: endpoints,
      orderId: order.id,
      transactionHash: txHash,
      minConfirmations: Math.max(2, Number(env.MIN_CONFIRMATIONS) || 2),
      fetchImpl,
      loadOrder: async (orderId) => {
        const row = await db.prepare("SELECT * FROM ajopeso_orders WHERE id = ?").bind(orderId).first();
        return mappedOrder(row);
      },
      claimTxHash: async ({ transactionHash, orderId, blockNumber, payer }) => {
        const insert = db.prepare(
          "INSERT OR IGNORE INTO ajopeso_payment_transaction_claims (transaction_hash, order_id, chain_id, block_number, created_at) SELECT ?, id, chain_id, ?, ? FROM ajopeso_orders WHERE id = ? AND status = 'pending' AND (expires_at > ? OR submitted_transaction_hash = ?) AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = ?) AND NOT EXISTS (SELECT 1 FROM ajopeso_refund_requests WHERE transaction_hash=?)",
        ).bind(transactionHash, blockNumber, new Date().toISOString(), orderId, new Date().toISOString(), transactionHash, transactionHash, transactionHash);
        const update = db.prepare(
          "UPDATE ajopeso_orders SET status = 'confirmed', transaction_hash = ?, submitted_transaction_hash = ?, confirmed_block = ?, payer_address = ?, confirmed_at = ? WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 FROM ajopeso_payment_transaction_claims WHERE transaction_hash = ? AND order_id = ?)",
        ).bind(transactionHash, transactionHash, blockNumber, payer, new Date().toISOString(), orderId, transactionHash, orderId);
        const cleanup = db.prepare(
          "DELETE FROM ajopeso_payment_transaction_claims WHERE transaction_hash = ? AND order_id = ? AND NOT EXISTS (SELECT 1 FROM ajopeso_orders WHERE id = ? AND status = 'confirmed' AND transaction_hash = ?)",
        ).bind(transactionHash, orderId, orderId, transactionHash);
        const event = db.prepare(
          "INSERT OR IGNORE INTO ajopeso_payment_events (id, order_id, event_type, transaction_hash, created_at) SELECT ?, id, 'order.confirmed', ?, ? FROM ajopeso_orders WHERE id = ? AND status = 'confirmed' AND transaction_hash = ?",
        ).bind(crypto.randomUUID(), transactionHash, new Date().toISOString(), orderId, transactionHash);
        const results = await db.batch([insert, update, cleanup, event]);
        return Number(results?.[1]?.meta?.changes || 0) === 1;
      },
    });
  } catch (error) {
    if (error?.status) throw error;
    if (/rpc_|RPC|fetch failed|network/i.test(String(error?.message || ""))) fail(503, "chain_verification_temporarily_unavailable");
    if (error?.code === "transaction_already_claimed" || /transaction_already_claimed/.test(String(error?.message || ""))) fail(409, "transaction_already_claimed");
    fail(422, "transaction_does_not_match_order");
  }
  if (result.state === "pending") {
    try {
      const update = await db.prepare(
        "UPDATE ajopeso_orders SET submitted_transaction_hash = ? WHERE id = ? AND status = 'pending' AND (expires_at > ? OR submitted_transaction_hash = ?) AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = ?)",
      ).bind(txHash, id, new Date().toISOString(), txHash, txHash).run();
      if (Number(update?.meta?.changes || 0) !== 1) fail(409, "transaction_already_claimed_or_order_changed");
    } catch (error) {
      if (error?.status) throw error;
      fail(409, "transaction_already_claimed_or_order_changed");
    }
    return json({ state: "pending", orderId: id, transactionHash: txHash, confirmations: result.confirmations, requiredConfirmations: result.requiredConfirmations, finalityStatus: result.finalityStatus || null }, 202, cors(request.headers.get("origin"), order.allowedOrigins));
  }
  if (typeof ctx?.waitUntil === "function") ctx.waitUntil(dispatchWebhooks(db, env, fetchImpl).catch(() => {}));
  return json({ state: "confirmed", orderId: id, transactionHash: txHash, confirmations: result.confirmations, requiredConfirmations: Math.max(2, Number(env.MIN_CONFIRMATIONS) || 2), finalityStatus: result.finalityStatus || null, blockNumber: result.blockNumber }, 200, cors(request.headers.get("origin"), order.allowedOrigins));
}

const BACKUP_TABLES = [
  "ajopeso_merchant_staff", "ajopeso_merchant_staff_audit",
  "ajopeso_accounting_entries",
  "ajopeso_payment_control",
  "ajopeso_payment_control_audit",
  "ajopeso_merchants",
  "ajopeso_merchant_audit",
  "ajopeso_orders",
  "ajopeso_order_context",
  "ajopeso_payment_events",
  "ajopeso_payment_transaction_claims",
  "ajopeso_webhook_endpoints",
  "ajopeso_webhook_deliveries",
  "ajopeso_refund_requests",
];
const PRODUCTION_BACKUP_TABLES = ["production_payment_control", "production_payment_control_audit",
  "production_payment_orders", "base_transaction_registry"];
const ROUTER_BACKUP_TABLES = ["ajopeso_router_scan", "ajopeso_router_scan_issues", "ajopeso_router_scan_resolutions"];
const BACKUP_MAX_ROWS = 100_000;
const BACKUP_MAX_BYTES = 8 * 1024 * 1024;

function base64Url(bytes) {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 8192) binary += String.fromCharCode(...view.subarray(i, i + 8192));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decodeBackupKey(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) fail(503, "backup_encryption_unavailable");
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/") + "=");
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (bytes.byteLength !== 32) fail(503, "backup_encryption_unavailable");
  return bytes;
}

async function createBackup(request, env, db) {
  await authenticateOperations(request, env);
  await initializeWebhooks(db);
  await initializeRefunds(db);
  await initializeOrderContext(db);
  const includeRouter = await routerSchemaReady(db);
  if (includeRouter) await initializeRouterScan(db);
  // Fail closed if the commercial schema is incomplete. A partial backup
  // would lose paid orders or the cross-route duplicate-payment guard.
  try {
    for (const table of PRODUCTION_BACKUP_TABLES) await db.prepare(`SELECT * FROM ${table} LIMIT 0`).all();
  } catch { fail(503, "production_backup_schema_unavailable"); }
  const backupTables = [...BACKUP_TABLES, ...PRODUCTION_BACKUP_TABLES, ...(includeRouter ? ROUTER_BACKUP_TABLES : []),
    ...(await pilotSchemaReady(db) ? ["ajopeso_pilot_orders"] : [])];
  await enforceRateLimit(db, "operations:backup-create", 4, 3600);
  const bucket = env.AJOLPESO_PAYMENT_BACKUPS;
  if (!bucket?.put) fail(503, "backup_storage_unavailable");
  const key = await crypto.subtle.importKey("raw", decodeBackupKey(env.BACKUP_ENCRYPTION_KEY), { name: "AES-GCM" }, false, ["encrypt"]);
  const createdAt = new Date().toISOString();
  const snapshot = { format: "ajolopeso-merchant-api-backup-v1", createdAt, chainId: CHAIN_ID, consistency: "atomic-d1-batch", excludedTables: ["ajopeso_rate_limits", "ajopeso_rpc_health_cache"], tables: {} };
  // D1 executes the batch in one SQLite transaction. Separate paginated reads
  // could otherwise capture an order and its claim at different moments.
  const pages = await db.batch(backupTables.map(table =>
    db.prepare(`SELECT * FROM ${table} ORDER BY rowid LIMIT ?`).bind(BACKUP_MAX_ROWS + 1)));
  if (!Array.isArray(pages) || pages.length !== backupTables.length) fail(503, "backup_snapshot_unavailable");
  for (const [index, table] of backupTables.entries()) {
    const rows = pages[index]?.results;
    if (!Array.isArray(rows) || pages[index]?.success === false) fail(503, "backup_snapshot_unavailable");
    if (rows.length > BACKUP_MAX_ROWS) fail(413, "backup_row_limit_exceeded");
    snapshot.tables[table] = rows;
  }
  const plaintext = new TextEncoder().encode(JSON.stringify(snapshot));
  if (plaintext.byteLength > BACKUP_MAX_BYTES) fail(413, "backup_size_limit_exceeded");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const envelope = JSON.stringify({ format: "ajolopeso-encrypted-backup-v1", algorithm: "AES-256-GCM", createdAt, iv: base64Url(iv), ciphertext: base64Url(ciphertext) });
  const backupId = crypto.randomUUID();
  const objectKey = `ajolopeso/backups/${createdAt.slice(0, 10)}/${createdAt.replaceAll(":", "-")}-${backupId}.json.enc`;
  await bucket.put(objectKey, envelope, { httpMetadata: { contentType: "application/json" }, customMetadata: { format: "ajolopeso-encrypted-backup-v1", createdAt } });
  return json({ backupId, createdAt, objectKey, encrypted: true, consistency: snapshot.consistency, excludedTables: snapshot.excludedTables, bytes: new TextEncoder().encode(envelope).byteLength, rowCounts: Object.fromEntries(backupTables.map((table) => [table, snapshot.tables[table].length])) }, 201);
}

async function listBackups(request, env) {
  await authenticateOperations(request, env);
  const bucket = env.AJOLPESO_PAYMENT_BACKUPS;
  if (!bucket?.list) fail(503, "backup_storage_unavailable");
  const cursor = new URL(request.url).searchParams.get("cursor");
  if (cursor !== null && (!cursor || cursor.length > 2048 || /[\x00-\x1f\x7f]/.test(cursor))) fail(400, "invalid_backup_cursor");
  const result = await bucket.list({ prefix: "ajolopeso/backups/", limit: 50,
    include: ["customMetadata"], ...(cursor ? { cursor } : {}) });
  return json({ backups: (result.objects || []).map((object) => ({ objectKey: object.key, uploaded: object.uploaded,
    bytes: object.size, encrypted: object.customMetadata?.format === "ajolopeso-encrypted-backup-v1" ? true : null })),
    truncated: Boolean(result.truncated), cursor: result.truncated ? result.cursor || null : null });
}

async function downloadBackup(request, env, db) {
  await authenticateOperations(request, env);
  await enforceRateLimit(db, "operations:backup-download", 12, 3600);
  const key = new URL(request.url).searchParams.get("key") || "";
  if (!/^ajolopeso\/backups\/\d{4}-\d{2}-\d{2}\/[0-9T.Z-]+-[a-f0-9-]{36}\.json\.enc$/.test(key)) fail(400, "invalid_backup_key");
  const bucket = env.AJOLPESO_PAYMENT_BACKUPS;
  if (!bucket?.get) fail(503, "backup_storage_unavailable");
  const object = await bucket.get(key);
  if (!object || object.customMetadata?.format !== "ajolopeso-encrypted-backup-v1") fail(404, "backup_not_found");
  return new Response(object.body, { headers: {
    "content-type": "application/json", "cache-control": "no-store",
    "content-disposition": 'attachment; filename="ajolopeso-backup.json.enc"',
    "x-content-type-options": "nosniff",
  } });
}

export async function handleRequest(request, env = {}, ctx = {}) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const db = env.AJOLPESO_PAYMENT_DB;
  const fetchImpl = env.FETCH || fetch;
  try {
    if (method === "GET" && url.pathname === "/healthz") {
      let open = false;
      try {
        const control = db?.prepare ? await readControl(db) : null;
        open = controlMatchesNetwork(control) && Number(control.payments_paused) === 0 &&
          env.PAYMENT_MODE === "production" && env.PRODUCTION_PAYMENTS_ENABLED === "true";
      } catch { /* Liveness remains available when the payment store is down. */ }
      return json({ ok: true, service: "ajolopeso-merchant-api", paymentIntakeOpen: open });
    }
    if (method === "GET" && url.pathname === "/openapi.json") return json(OPENAPI);
    if (method === "GET" && (url.pathname === "/operations" || url.pathname === "/operations/")) {
      return new Response(OPERATIONS_HTML, { headers: {
        "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
        "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      } });
    }
    if (method === "GET" && (url.pathname === "/merchant" || url.pathname === "/merchant/")) {
      return new Response(DASHBOARD_HTML, { status: 200, headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      } });
    }
    const payPage = /^\/pay\/([0-9a-f-]{36})\/?$/.exec(url.pathname);
    if (method === "GET" && payPage) {
      return new Response(CHECKOUT_HTML, { status: 200, headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      } });
    }
    if (method === "GET" && url.pathname === "/readyz") {
      const state = await productionReady(env, fetchImpl);
      return json({ ok: state.ready, service: "ajolopeso-merchant-api", paymentMode: "production", chainId: CHAIN_ID, token: "USDC", databaseHealthy: Boolean(state.control), orderSchemaReady: state.orderSchemaReady, pilotSchemaReady: state.pilotReady, recipientProofSchemaReady: state.recipientProofSchemaReady, paymentControlHealthy: controlMatchesNetwork(state.control), rpcChecks: state.rpcChecks.length, rpcEndpointsHealthy: state.rpcChecks.filter((x) => x.healthy).length, rpcDiagnostics: state.rpcChecks.map(x => ({ healthy: x.healthy, failures: x.failures || {}, ...(x.rateLimit ? { rateLimit: x.rateLimit } : {}) })), secretsConfigured: state.secretsReady, backupStorageConfigured: state.backupReady, confirmationPolicyConfigured: state.confirmationsReady, paymentsPaused: Number(state.control?.payments_paused) !== 0, paymentIntakeOpen: state.paymentIntakeOpen, transactionsSent: false }, state.ready ? 200 : 503);
    }
    if (!db?.prepare) fail(503, "payment_database_unavailable");

    if (method === "POST" && url.pathname === "/v1/operations/migrations/invoice-router") {
      await authenticateOperations(request, env);
      await enforceRateLimit(db, "operations:invoice-router-migration", 10, 3600);
      return await migrateRouterSchema(request, env, db);
    }

    const ipRateScope = url.pathname.startsWith("/v1/operations/") ? "operations"
      : url.pathname.startsWith("/v1/merchant/") ? "merchant"
        : url.pathname.startsWith("/v1/public/orders/") ? "public" : null;
    if (ipRateScope) await enforceClientIpLimit(request, env, db, ipRateScope);

    if (method === "POST" && url.pathname === "/v1/operations/webhooks/register") {
      await authenticateOperations(request, env);
      await enforceRateLimit(db, "operations:webhook-register", 20, 3600);
      const body = await readJson(request);
      if (Object.keys(body).some(k => !["merchantId","url","secret"].includes(k))) fail(400, "invalid_webhook_configuration");
      try { return json(await registerWebhook(db, env, body.merchantId, body.url, body.secret), 201); }
      catch { fail(400, "invalid_webhook_configuration"); }
    }
    if (method === "POST" && url.pathname === "/v1/automation/webhooks/dispatch") {
      const root=env.OPERATIONS_BEARER_TOKEN;
      if(typeof root!=="string" || root.length<32) fail(503,"dispatcher_unavailable");
      const scoped=await hmac(root,"ajolopeso-webhook-dispatch-v1");
      if(!equalSecret(bearer(request),scoped)) fail(401,"invalid_dispatch_credentials");
      await enforceRateLimit(db,"automation:webhook-dispatch",120,3600);
      return json(await dispatchWebhooks(db,env,fetchImpl));
    }
    if (method === "POST" && url.pathname === "/v1/automation/router-reconciliation") {
      const root = env.OPERATIONS_BEARER_TOKEN;
      if (typeof root !== "string" || root.length < 32) fail(503, "dispatcher_unavailable");
      const scoped = await hmac(root, "ajolopeso-router-reconciliation-v1");
      if (!equalSecret(bearer(request), scoped)) fail(401, "invalid_dispatch_credentials");
      await enforceRateLimit(db, "automation:router-reconciliation", 180, 3600);
      await initializeRefunds(db);
      return json(await reconcileRouterEvents({ db, env, urls: await settlementRpcUrls(env, fetchImpl), fetchImpl,
        mapOrder: mappedOrder, verifySettlement: verifyRouterSettlement }));
    }
    if (method === "POST" && url.pathname === "/v1/operations/webhooks/dispatch") {
      await authenticateOperations(request, env);
      await enforceRateLimit(db, "operations:webhook-dispatch", 120);
      return json(await dispatchWebhooks(db, env, fetchImpl));
    }
    if (method === "POST" && url.pathname === "/v1/operations/webhooks/retry") {
      await authenticateOperations(request, env);
      await enforceRateLimit(db, "operations:webhook-retry", 30);
      const body = await readJson(request);
      if (Object.keys(body).length !== 2 || !UUID.test(body.eventId || "") || !UUID.test(body.endpointId || "")) fail(400, "invalid_webhook_retry");
      await initializeWebhooks(db);
      const result = await db.prepare(`UPDATE ajopeso_webhook_deliveries SET attempts=0,next_attempt_at=?,lease_id=NULL,lease_until=NULL
        WHERE event_id=? AND endpoint_id=? AND attempts>=5 AND delivered_at IS NULL
        AND (lease_until IS NULL OR lease_until<=?) AND EXISTS
        (SELECT 1 FROM ajopeso_webhook_endpoints WHERE id=? AND active=1)`)
        .bind(new Date().toISOString(), body.eventId, body.endpointId, new Date().toISOString(), body.endpointId).run();
      if (Number(result.meta?.changes || 0) !== 1) fail(409, "webhook_not_retryable");
      return json({ queued: true });
    }
    const webhookDisable = /^\/v1\/operations\/webhooks\/([0-9a-f-]{36})\/disable$/.exec(url.pathname);
    if (webhookDisable && method === "POST") {
      await authenticateOperations(request, env);
      await initializeWebhooks(db);
      const result = await db.prepare("UPDATE ajopeso_webhook_endpoints SET active=0 WHERE id=? AND active=1").bind(webhookDisable[1]).run();
      if (Number(result.meta?.changes || 0) !== 1) fail(404, "active_webhook_not_found");
      return json({ disabled: true });
    }
    if (method === "GET" && url.pathname === "/v1/merchant/webhook-deliveries") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, `merchant:${merchant.id}:webhook-deliveries`, 60);
      await initializeWebhooks(db);
      const rows = await db.prepare(`SELECT d.event_id AS eventId,d.attempts,d.next_attempt_at AS nextAttemptAt,
        d.delivered_at AS deliveredAt,d.last_status AS lastStatus FROM ajopeso_webhook_deliveries d
        JOIN ajopeso_webhook_endpoints w ON w.id=d.endpoint_id WHERE w.merchant_id=? ORDER BY d.next_attempt_at DESC LIMIT 100`)
        .bind(merchant.id).all();
      return json({ deliveries: rows.results || [] });
    }
    if (url.pathname === "/v1/merchant/refunds" && method === "POST") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, `merchant:${merchant.id}:refund-create`, 30);
      const body = await readJson(request);
      if (Object.keys(body).length !== 1 || !UUID.test(body.orderId || "")) fail(400, "valid_order_id_required");
      try { return json(await createRefund(db, merchant.id, body.orderId, digest), 201); }
      catch (error) {
        if (error.message === "confirmed_order_required") fail(404, "confirmed_order_not_found");
        fail(503, "refund_storage_unavailable");
      }
    }
    if (url.pathname === "/v1/merchant/refunds" && method === "GET") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, `merchant:${merchant.id}:refund-list`, 60);
      await initializeRefunds(db);
      const rows = await db.prepare("SELECT * FROM ajopeso_refund_requests WHERE merchant_id=? ORDER BY created_at DESC LIMIT 100")
        .bind(merchant.id).all();
      return json({ refunds: (rows.results || []).map(refundOrder) });
    }
    const refundVerify = /^\/v1\/merchant\/refunds\/([0-9a-f-]{36})\/verify$/.exec(url.pathname);
    if (refundVerify && method === "POST") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, `merchant:${merchant.id}:refund-verify`, 30);
      await initializeRefunds(db);
      const row = await db.prepare("SELECT * FROM ajopeso_refund_requests WHERE id=? AND merchant_id=?")
        .bind(refundVerify[1], merchant.id).first();
      if (!row) fail(404, "refund_not_found");
      const body = await readJson(request);
      if (Object.keys(body).length !== 2 || !TX_HASH.test(body.transactionHash || "") ||
        typeof body.payerAuthorization !== "string" || !/^0x[0-9a-f]{130}$/i.test(body.payerAuthorization)) fail(400, "invalid_refund_evidence");
      const hash = body.transactionHash.toLowerCase();
      if (row.status === "confirmed") {
        if (row.transaction_hash !== hash) fail(409, "refund_already_confirmed");
        return json({ state: "confirmed", refund: refundOrder(row) });
      }
      const endpoints = await settlementRpcUrls(env, fetchImpl);
      if (!endpoints) fail(503, "production_rpc_unavailable");
      let result;
      try {
        result = await verifyAjopBaseUsdcPayment({ rpcUrl: endpoints, fetchImpl, orderId: row.id, transactionHash: hash,
          payerAuthorization: body.payerAuthorization, minConfirmations: Math.max(2, Number(env.MIN_CONFIRMATIONS) || 2),
          loadOrder: async () => refundOrder(row),
          claimTxHash: async ({ transactionHash, blockNumber }) => {
            const update = await db.prepare(`UPDATE ajopeso_refund_requests SET status='confirmed',transaction_hash=?,confirmed_block=?,confirmed_at=?
              WHERE id=? AND status='requested' AND NOT EXISTS
              (SELECT 1 FROM ajopeso_payment_transaction_claims WHERE transaction_hash=?)`)
              .bind(transactionHash, blockNumber, new Date().toISOString(), row.id, transactionHash).run();
            return Number(update.meta?.changes || 0) === 1;
          },
        });
      } catch (error) {
        if (error?.code === "transaction_already_claimed") fail(409, "transaction_already_claimed");
        if (/rpc_|RPC|fetch failed|network/i.test(String(error?.message || ""))) fail(503, "chain_verification_temporarily_unavailable");
        fail(422, "refund_evidence_does_not_match");
      }
      if (result.state === "pending") return json({ state: "pending", transactionHash: hash, finalityStatus: result.finalityStatus }, 202);
      const updated = await db.prepare("SELECT * FROM ajopeso_refund_requests WHERE id=?").bind(row.id).first();
      return json({ state: "confirmed", refund: refundOrder(updated) });
    }

    if (method === "POST" && url.pathname === "/v1/operations/merchants") return await newMerchant(request, env, db);
    if (method === "POST" && url.pathname === "/v1/operations/migrations/recipient-proof") return await migrateRecipientProof(request, env, db);
    const recipientProof = /^\/v1\/operations\/merchants\/([0-9a-f-]{36})\/verify-recipient$/.exec(url.pathname);
    if (recipientProof && method === "POST") return await verifyMerchantRecipient(request, env, db, recipientProof[1]);
    if (method === "POST" && url.pathname === "/v1/operations/backups") return await createBackup(request, env, db);
    if (method === "GET" && url.pathname === "/v1/operations/backups") return await listBackups(request, env);
    if (method === "GET" && url.pathname === "/v1/operations/backups/download") return await downloadBackup(request, env, db);
    const credentialAction = /^\/v1\/operations\/merchants\/([0-9a-f-]{36})\/(rotate-key|disable)$/.exec(url.pathname);
    if (credentialAction && method === "POST") return await manageMerchantCredential(request, env, db, credentialAction[1], credentialAction[2] === "rotate-key" ? "rotate" : "disable");
    if (method === "GET" && url.pathname === "/v1/operations/payment-intake") {
      await authenticateOperations(request, env);
      const control = await readControl(db);
      if (!controlMatchesNetwork(control)) fail(503, "payment_control_unavailable");
      return json({ paused: Number(control.payments_paused) !== 0, updatedAt: control.updated_at });
    }
    if (method === "GET" && url.pathname === "/v1/operations/router-reconciliation") {
      await authenticateOperations(request, env);
      const config = routerScanConfig(env);
      if (!config) return json({ configured: false });
      await initializeRouterScan(db);
      const cursor = await db.prepare("SELECT next_block,next_log_index,checked_at,last_error,finalized_block,caught_up_at FROM ajopeso_router_scan WHERE router_key=?").bind(config.key).first();
      const issues = await db.prepare(`SELECT i.transaction_hash,i.log_index,i.order_id,i.reason,i.created_at,r.evidence_ref,r.resolved_at
        FROM ajopeso_router_scan_issues i LEFT JOIN ajopeso_router_scan_resolutions r ON r.router_key=i.router_key
          AND r.transaction_hash=i.transaction_hash AND r.log_index=i.log_index
        WHERE i.router_key=? ORDER BY (r.resolved_at IS NULL) DESC,i.created_at DESC LIMIT 100`).bind(config.key).all();
      return json({ configured: true, ready: await routerScanReady(db, env), cursor, issues: issues.results || [] });
    }
    if (method === "POST" && url.pathname === "/v1/operations/router-reconciliation/resolve") {
      await authenticateOperations(request, env);
      await enforceRateLimit(db, "operations:router-issue-resolve", 30);
      const body = await readJson(request);
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !["transactionHash", "logIndex", "evidenceRef"].includes(k))) fail(400, "invalid_router_issue_resolution");
      const result = await resolveRouterScanIssue(db, env, body);
      if (result === "invalid") fail(400, "invalid_router_issue_resolution");
      if (result !== "resolved") fail(409, "router_issue_not_open");
      return json({ state: "resolved" });
    }
    if (method === "POST" && url.pathname === "/v1/operations/payment-intake") return await setPause(request, env, db, fetchImpl);
    if (method === "POST" && url.pathname === "/v1/operations/pilot-orders") return await createPilotOrder(request, env, db, fetchImpl);
    const closePilot = /^\/v1\/operations\/pilot-orders\/([0-9a-f-]{36})\/close$/.exec(url.pathname);
    if (method === "POST" && closePilot) {
      await authenticateOperations(request, env);
      if (!UUID.test(closePilot[1]) || !await pilotSchemaReady(db)) fail(503, "pilot_schema_unavailable");
      const result = await db.prepare("UPDATE ajopeso_pilot_orders SET revoked_at = COALESCE(revoked_at, ?) WHERE order_id = ?")
        .bind(new Date().toISOString(), closePilot[1]).run();
      if (Number(result?.meta?.changes || 0) !== 1) fail(404, "pilot_order_not_found");
      return json({ orderId: closePilot[1], closed: true });
    }

    if (url.pathname === "/v1/merchant/staff" && (method === "GET" || method === "POST")) {
      const merchant=await authenticateMerchant(request,db);
      await enforceRateLimit(db,"merchant:"+merchant.id+":staff",30);
      if(method==="GET") return json(await listStaff(db,merchant.id));
      return json(await createStaff(db,merchant.id,await readJson(request),randomToken,digest),201);
    }
    const staffAction=/^\/v1\/merchant\/staff\/([0-9a-f-]{36})\/(rotate|revoke)$/.exec(url.pathname);
    if (staffAction && method==="POST") {
      const merchant=await authenticateMerchant(request,db);
      await enforceRateLimit(db,"merchant:"+merchant.id+":staff-change",30);
      return json(await changeStaff(db,merchant.id,staffAction[1],staffAction[2],randomToken,digest));
    }
    if (url.pathname === "/v1/merchant/accounting" && method === "GET") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, "merchant:"+merchant.id+":accounting-read", 30);
      return json(await accountingReport(db, merchant.id));
    }
    if (url.pathname === "/v1/merchant/accounting/entries" && method === "POST") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, "merchant:"+merchant.id+":accounting-write", 60);
      const body = await readJson(request);
      return json(await appendAccountingEntry(db, merchant.id, request.headers.get("idempotency-key"), body), 201);
    }
    if (url.pathname === "/v1/merchant/orders" && method === "POST") return await createOrder(request, env, db);
    if (url.pathname === "/v1/merchant/orders" && method === "GET") {
      const merchant = await authenticateMerchant(request, db);
      return await listOrders(request, merchant, db);
    }
    if (url.pathname === "/v1/merchant/orders/export.csv" && method === "GET") {
      const merchant = await authenticateMerchant(request, db);
      return await exportOrders(request, merchant, db);
    }
    if (url.pathname === "/v1/merchant/orders/export.json" && method === "GET") {
      const merchant = await authenticateMerchant(request, db);
      return await exportOrders(request, merchant, db, "json");
    }
    const cancel = /^\/v1\/merchant\/orders\/([0-9a-f-]{36})\/cancel$/.exec(url.pathname);
    if (cancel && method === "POST") {
      const merchant = await authenticateMerchant(request, db);
      await enforceRateLimit(db, `merchant:${merchant.id}:cancel-order`, 30);
      const now = new Date().toISOString();
      const results = await db.batch([
        db.prepare("UPDATE ajopeso_orders SET status = CASE WHEN expires_at <= ? THEN 'expired' ELSE 'cancelled' END WHERE id = ? AND merchant_id = ? AND status = 'pending' AND submitted_transaction_hash IS NULL").bind(now, cancel[1], merchant.id),
        db.prepare("INSERT OR IGNORE INTO ajopeso_payment_events (id, order_id, event_type, created_at) SELECT ?, id, 'order.cancelled', ? FROM ajopeso_orders WHERE id = ? AND status = 'cancelled'").bind(crypto.randomUUID(), now, cancel[1]),
      ]);
      const update = results?.[0];
      const row = await db.prepare("SELECT * FROM ajopeso_orders WHERE id = ? AND merchant_id = ?").bind(cancel[1], merchant.id).first();
      if (!row) fail(404, "order_not_found");
      if (row.status === "pending") fail(409, "order_payment_already_submitted");
      return json({ ...publicOrder(mappedOrder(row)), replayed: Number(update?.meta?.changes || 0) !== 1, latePaymentNote: "Una transferencia en cadena no se puede revertir; una devolución es una nueva transacción." });
    }
    const publicMatch = /^\/v1\/public\/orders\/([0-9a-f-]{36})(?:\/(transactions))?$/.exec(url.pathname);
    if (publicMatch && method === "OPTIONS") {
      const row = await db.prepare("SELECT allowed_origins FROM ajopeso_merchants m JOIN ajopeso_orders o ON o.merchant_id = m.id WHERE o.id = ?").bind(publicMatch[1]).first();
      if (!row) fail(404, "order_not_found");
      return new Response(null, { status: 204, headers: cors(request.headers.get("origin"), jsonArray(row.allowed_origins)) });
    }
    if (publicMatch && method === "GET" && !publicMatch[2]) {
      const order = await publicOrderAccess(publicMatch[1], request, db);
      let routerDetails = {};
      if (order.paymentMethod === "base-invoice-router") {
        const config = orderRouter(env, order), urls = await settlementRpcUrls(env, fetchImpl);
        if (!urls) fail(503, "production_rpc_unavailable");
        try {
          const state = await inspectRouterInvoice({ order, config, urls, fetchImpl });
          routerDetails = { routerState: state.state, routerPayment: { approveExact: routerCalls(order, config).approveExact, pay: routerCalls(order, config).pay } };
        } catch { fail(503, "router_state_unavailable"); }
      }
      const routerDisabled = order.paymentMethod === "base-invoice-router" && env.BASE_INVOICE_ROUTER_ENABLED !== "true";
      const control = await readControl(db);
      const configured = controlMatchesNetwork(control) && env.PAYMENT_MODE === "production" && env.PRODUCTION_PAYMENTS_ENABLED === "true";
      const paused = routerDisabled || !configured || await pilotCheckoutPaused(db, order.id, Number(control?.payments_paused) === 0);
      return json({ ...publicOrder(order), ...routerDetails, paymentsPaused: paused }, 200, cors(request.headers.get("origin"), order.allowedOrigins));
    }
    if (publicMatch && method === "POST" && publicMatch[2] === "transactions") return await submitAndVerify(publicMatch[1], request, env, db, fetchImpl, ctx);
    fail(404, "not_found");
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 503;
    const code = /^[a-z0-9_:-]{1,80}$/i.test(String(error?.code || "")) ? error.code : "merchant_api_unavailable";
    let corsHeaders = {};
    const publicOrderMatch = /^\/v1\/public\/orders\/([0-9a-f-]{36})(?:\/transactions)?$/.exec(url.pathname);
    const origin = request.headers.get("origin");
    if (publicOrderMatch && origin && db?.prepare) {
      try {
        const row = await db.prepare(
          "SELECT m.allowed_origins FROM ajopeso_orders o JOIN ajopeso_merchants m ON m.id = o.merchant_id WHERE o.id = ?",
        ).bind(publicOrderMatch[1]).first();
        if (row) corsHeaders = cors(origin, jsonArray(row.allowed_origins));
      } catch { corsHeaders = {}; }
    }
    const errorHeaders = Number.isInteger(error?.retryAfter) ? { "retry-after": String(error.retryAfter) } : {};
    return json({ error: code }, status, { ...corsHeaders, ...errorHeaders });
  }
}

export default {
  async fetch(request, env, ctx) {
    const response = await productionPayments(request, env);
    return response ?? handleRequest(request, env, ctx);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      if (!routerScanConfig(env)) return;
      const db = env.AJOLPESO_PAYMENT_DB;
      await initializeRefunds(db);
      await reconcileRouterEvents({ db, env, urls: await settlementRpcUrls(env, env.FETCH || fetch), fetchImpl: env.FETCH || fetch,
        mapOrder: mappedOrder, verifySettlement: verifyRouterSettlement });
      await dispatchWebhooks(db, env, env.FETCH || fetch);
    })());
    ctx.waitUntil(dispatchWebhooks(env.AJOLPESO_PAYMENT_DB, env, env.FETCH || fetch));
  },
};
