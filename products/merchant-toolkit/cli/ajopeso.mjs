import { createAjolopesoCheckout } from "../connectors/node-checkout.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { provisionMerchant } from "../../../server/merchant-provisioning.js";
import { EVM_TESTNETS } from "../../../sdk/evm-testnets.js";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,128}$/;
const ENDPOINT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function origin(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError(`${name} must be an absolute HTTPS URL.`); }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new TypeError(`${name} must use HTTPS except on localhost.`);
  if (url.username || url.password || url.search || url.hash) throw new TypeError(`${name} must be an origin without credentials, query, or fragment.`);
  return url.origin;
}

function option(argv, key, { required = false, fallback = null } = {}) {
  const flag = `--${key}`;
  const index = argv.indexOf(flag);
  if (index < 0) {
    if (required) throw new TypeError(`${flag} is required.`);
    return fallback;
  }
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new TypeError(`${flag} needs a value.`);
  if (argv.indexOf(flag, index + 1) >= 0) throw new TypeError(`${flag} must appear once.`);
  return value;
}

function parseLimit(value) {
  if (!/^\d+$/.test(value)) throw new TypeError("--limit must be a positive integer.");
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw new RangeError("--limit must be between 1 and 500.");
  return limit;
}

function requireConfig(env) {
  const apiOrigin = origin(env.AJOLPESO_API_ORIGIN || "", "AJOLPESO_API_ORIGIN");
  const apiKey = env.AJOLPESO_MERCHANT_API_KEY;
  if (typeof apiKey !== "string" || apiKey.length < 32 || /\s/.test(apiKey)) {
    throw new TypeError("Set AJOLPESO_MERCHANT_API_KEY in the process environment; never pass it as a command argument.");
  }
  return { apiOrigin, apiKey };
}

async function apiRequest({ apiOrigin, apiKey, path, method = "GET", body, idempotencyKey, fetchImpl }) {
  let response;
  try {
    response = await fetchImpl(new URL(path, apiOrigin), {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        ...(body ? { "content-type": "application/json" } : {}),
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("Ajolopeso API request failed; check the configured HTTPS service and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = typeof data?.error === "string" && /^[a-z0-9_]{1,80}$/.test(data.error) ? data.error : "api_error";
    const error = new Error(`Ajolopeso API returned HTTP ${response.status} (${code}).`);
    error.status = response.status;
    error.code = code;
    throw error;
  }
  if (!data || typeof data !== "object") throw new Error("Ajolopeso API returned an invalid response.");
  return data;
}

function projectOrders(data) {
  if (!Array.isArray(data.orders)) throw new Error("Ajolopeso API response did not contain an orders page.");
  return {
    total: data.total,
    limit: data.limit,
    offset: data.offset,
    nextOffset: data.nextOffset,
    orders: data.orders.map((order) => ({
      id: order.id,
      status: order.status,
      amountAtomic: order.amountAtomic,
      tokenSymbol: order.tokenSymbol,
      chainId: order.chainId,
      createdAt: order.createdAt,
      expiresAt: order.expiresAt,
      transactionHash: order.transactionHash,
    })),
  };
}

async function createTestnetCheckout({ config, checkoutOrigin, amountAtomic, idempotencyKey, fetchImpl }) {
  const result = await apiRequest({
    ...config,
    path: "/v1/merchant/orders",
    method: "POST",
    body: { amountAtomic },
    idempotencyKey,
    fetchImpl,
  });
  const chainId = Number(result.chainId);
  if (result.environment !== "testnet" || !EVM_TESTNETS[chainId]
    || typeof result.tokenAddress !== "string" || !/^0x[0-9a-f]{40}$/i.test(result.tokenAddress)
    || typeof result.tokenSymbol !== "string" || !/^[A-Za-z0-9._-]{1,12}$/.test(result.tokenSymbol)
    || !Number.isInteger(result.tokenDecimals) || result.tokenDecimals < 0 || result.tokenDecimals > 36
    || result.amountAtomic !== amountAtomic || !ENDPOINT_ID.test(result.id)
    || !/^[_A-Za-z0-9-]{32,128}$/.test(result.customerToken || "")) {
    throw new Error("Testnet order response is incomplete or does not match the explicit sandbox environment.");
  }
  const checkout = new URL(checkoutOrigin);
  const checkoutUrl = new URL("/", checkout);
  checkoutUrl.hash = new URLSearchParams({ orderId: result.id, token: result.customerToken }).toString();
  return {
    orderId: result.id,
    status: result.status,
    environment: "testnet",
    network: EVM_TESTNETS[chainId].name,
    chainId,
    tokenSymbol: result.tokenSymbol,
    tokenDecimals: result.tokenDecimals,
    amountAtomic: result.amountAtomic,
    expiresAt: result.expiresAt,
    replayed: Boolean(result.replayed),
    checkoutUrl: result.status === "pending" ? checkoutUrl.toString() : null,
    warning: "TESTNET TOKEN: no monetary value. The checkout URL is an order-scoped bearer link; deliver only to the intended tester and never log it.",
  };
}

export async function runAjolopesoCli(argv, {
  env = process.env,
  fetchImpl = globalThis.fetch,
  poolFactory = (options) => new Pool(options),
  readProofFile = readFile,
  write = (text) => process.stdout.write(`${text}\n`),
} = {}) {
  const [resource, action, ...rest] = argv;
  if (resource === "help" || !resource) {
    write("Production order options: --payment-method direct|base-invoice-router [--expected-payer <address>] [--router-address <address> --router-treasury <address>]. Router orders return an unsigned manager registration call.");
    write("Ajolopeso Merchant CLI (local reference; no production service is implied)\n  merchant provision --environment testnet|production --name <name> --chain-id <id> --token-address <address> --recipient <address> --origins <https-origin[,https-origin]> [--token-symbol <symbol> --token-decimals <0-36>]\n  order create --environment testnet|production --amount-atomic <integer> --idempotency-key <stable-key>\n  order list [--status pending|confirmed|expired|cancelled] [--limit 100] [--offset 0]\n  webhook list\n  webhook deliveries --endpoint-id <uuid> [--status pending|delivered|dead] [--limit 100]\nTestnet merchants must provide configured token display symbol/decimals; this metadata does not prove token authenticity or value. Production metadata is fixed by the allowlist. Provisioning writes to DATABASE_URL and prints a new API key once. Production provisioning requires explicit runtime flags. API commands use AJOLPESO_API_ORIGIN and AJOLPESO_MERCHANT_API_KEY; creating any checkout also needs AJOLPESO_CHECKOUT_ORIGIN. Test orders use valueless test tokens; production order creation is Base native USDC only. Never pass API keys in arguments or log scoped buyer URLs.");
    return 0;
  }
  if (resource === "merchant" && action === "provision") {
    if (!env.DATABASE_URL) throw new TypeError("DATABASE_URL must come from the operator-controlled database secret manager.");
    const environment = option(rest, "environment", { required: true });
    const name = option(rest, "name", { required: true });
    const chainIdRaw = option(rest, "chain-id", { required: true });
    if (!/^\d+$/.test(chainIdRaw) || !Number.isSafeInteger(Number(chainIdRaw))) throw new TypeError("--chain-id must be a positive network ID.");
    const tokenAddress = option(rest, "token-address", { required: true });
    const tokenSymbol = option(rest, "token-symbol");
    const tokenDecimalsRaw = option(rest, "token-decimals");
    if (tokenDecimalsRaw !== null && !/^\d{1,2}$/.test(tokenDecimalsRaw)) throw new TypeError("--token-decimals must be an integer from 0 to 36.");
    const tokenDecimals = tokenDecimalsRaw === null ? undefined : Number(tokenDecimalsRaw);
    const recipient = option(rest, "recipient", { required: true });
    const origins = option(rest, "origins", { required: true }).split(",");
    const proofPath = option(rest, "recipient-proof-file");
    const recipientProof = proofPath ? JSON.parse(await readProofFile(proofPath, "utf8")) : undefined;
    const pool = poolFactory({
      connectionString: env.DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5000,
      ssl: env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
    });
    try {
      const result = await provisionMerchant({
        pool, name, chainId: Number(chainIdRaw), tokenAddress, tokenSymbol: tokenSymbol ?? undefined, tokenDecimals, recipient, origins, environment, recipientProof,
        productionPaymentsEnabled: env.PAYMENT_MODE === "production" && env.PRODUCTION_PAYMENTS_ENABLED === "true",
      });
      write(JSON.stringify({ ...result, apiKeyWarning: "Shown once. Store in the merchant server secret manager; never commit or send it to the browser." }, null, 2));
    } finally {
      await pool.end();
    }
    return 0;
  }
  const config = requireConfig(env);
  if (resource === "order" && action === "create") {
    const environment = option(rest, "environment", { required: true });
    if (!new Set(["testnet", "production"]).has(environment)) throw new TypeError("--environment must be testnet or production.");
    const amountAtomic = option(rest, "amount-atomic", { required: true });
    if (!/^[1-9][0-9]*$/.test(amountAtomic) || BigInt(amountAtomic) >= (1n << 256n)) throw new TypeError("--amount-atomic must be a positive uint256 decimal string in the merchant's configured token units.");
    const idempotencyKey = option(rest, "idempotency-key", { required: true });
    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) throw new TypeError("--idempotency-key must be 16–128 safe characters; reuse it to retry the same store order.");
    const checkoutOrigin = origin(env.AJOLPESO_CHECKOUT_ORIGIN || "", "AJOLPESO_CHECKOUT_ORIGIN");
    if (environment === "testnet") {
      if (["payment-method", "expected-payer", "router-address", "router-treasury"].some(key => option(rest, key) !== null)) {
        throw new TypeError("Production payment method options are unavailable for testnet orders.");
      }
      const result = await createTestnetCheckout({ config, checkoutOrigin, amountAtomic, idempotencyKey, fetchImpl });
      write(JSON.stringify(result, null, 2));
      return 0;
    }
    const paymentMethod = option(rest, "payment-method", { fallback: "direct" });
    const expectedPayer = option(rest, "expected-payer");
    const routerAddress = option(rest, "router-address");
    const routerTreasury = option(rest, "router-treasury");
    const result = await createAjolopesoCheckout({
      apiOrigin: config.apiOrigin,
      merchantApiKey: config.apiKey,
      checkoutOrigin,
      amountAtomic,
      idempotencyKey,
      expectedPayer,
      paymentMethod,
      routerAddress,
      routerTreasury,
      fetchImpl,
    });
    const output = { ...result, warning: "The checkout URL contains an order-scoped bearer token. Send it only to the intended buyer and do not write it to logs or tickets." };
    write(JSON.stringify(output, null, 2));
    return 0;
  }
  if (resource === "order" && action === "list") {
    const limit = parseLimit(option(rest, "limit", { fallback: "100" }));
    const offsetRaw = option(rest, "offset", { fallback: "0" });
    if (!/^\d+$/.test(offsetRaw) || Number(offsetRaw) > 1_000_000) throw new RangeError("--offset must be between 0 and 1000000.");
    const status = option(rest, "status");
    if (status && !["pending", "confirmed", "expired", "cancelled"].includes(status)) throw new TypeError("--status must be pending, confirmed, expired, or cancelled.");
    const query = new URLSearchParams({ limit: String(limit), offset: String(Number(offsetRaw)) });
    if (status) query.set("status", status);
    const data = await apiRequest({ ...config, path: `/v1/merchant/orders?${query}`, fetchImpl });
    write(JSON.stringify(projectOrders(data), null, 2));
    return 0;
  }
  if (resource === "webhook" && action === "list") {
    const data = await apiRequest({ ...config, path: "/v1/merchant/webhooks", fetchImpl });
    if (!Array.isArray(data.endpoints)) throw new Error("Ajolopeso API response did not contain webhook endpoints.");
    write(JSON.stringify({ endpoints: data.endpoints.map(({ id, host, eventTypes, active, createdAt, deactivatedAt }) => ({ id, host, eventTypes, active, createdAt, deactivatedAt })) }, null, 2));
    return 0;
  }
  if (resource === "webhook" && action === "deliveries") {
    const endpointId = option(rest, "endpoint-id", { required: true });
    if (!ENDPOINT_ID.test(endpointId)) throw new TypeError("--endpoint-id must be a UUID.");
    const limit = parseLimit(option(rest, "limit", { fallback: "100" }));
    const status = option(rest, "status");
    if (status && !["pending", "delivered", "dead"].includes(status)) throw new TypeError("--status must be pending, delivered, or dead.");
    const query = new URLSearchParams({ limit: String(limit) });
    if (status) query.set("status", status);
    const data = await apiRequest({ ...config, path: `/v1/merchant/webhooks/${endpointId}/deliveries?${query}`, fetchImpl });
    if (!Array.isArray(data.deliveries)) throw new Error("Ajolopeso API response did not contain webhook deliveries.");
    const deliveries = data.deliveries.map(({ id, eventType, orderId, status: deliveryStatus, attempts, manualRetries, nextAttemptAt, lastHttpStatus, lastErrorCode, createdAt, deliveredAt }) => ({
      id, eventType, orderId, status: deliveryStatus, attempts, manualRetries, nextAttemptAt, lastHttpStatus, lastErrorCode, createdAt, deliveredAt,
    }));
    write(JSON.stringify({ endpointId: data.endpointId, endpointActive: data.endpointActive, total: data.total, deliveries }, null, 2));
    return 0;
  }
  throw new TypeError("Unknown command. Run `node ajopeso.mjs help` for usage.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runAjolopesoCli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
