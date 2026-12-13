const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,128}$/;
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CUSTOMER_TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
const BASE_MAINNET_CHAIN_ID = 8453;
const BASE_NATIVE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function requireHttpsOrigin(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError(`${label} must be an absolute URL.`); }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new TypeError(`${label} must use HTTPS outside localhost.`);
  }
  if (url.username || url.password || url.search || url.hash) throw new TypeError(`${label} must be an origin without credentials, query, or fragment.`);
  return url;
}

/**
 * Create an order from a trusted commerce backend and return its buyer checkout URL.
 * Keep merchantApiKey on the server. The idempotency key should be stable for one
 * commerce order and must not contain customer data.
 */
export async function createAjolopesoCheckout({
  apiOrigin,
  merchantApiKey,
  checkoutOrigin,
  amountAtomic,
  idempotencyKey,
  expectedPayer = null,
  ttlSeconds = 900,
  fetchImpl = globalThis.fetch,
}) {
  const api = requireHttpsOrigin(apiOrigin, "apiOrigin");
  const checkout = requireHttpsOrigin(checkoutOrigin, "checkoutOrigin");
  if (typeof merchantApiKey !== "string" || merchantApiKey.length < 32 || /\s/.test(merchantApiKey)) {
    throw new TypeError("merchantApiKey must be a server-side bearer key.");
  }
  if (typeof amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(amountAtomic) || BigInt(amountAtomic) >= (1n << 256n)) {
    throw new TypeError("amountAtomic must be a positive uint256 decimal string.");
  }
  if (typeof idempotencyKey !== "string" || !IDEMPOTENCY_KEY.test(idempotencyKey)) {
    throw new TypeError("idempotencyKey must be 16–128 safe characters and stable for this commerce order.");
  }
  if (expectedPayer !== null && (typeof expectedPayer !== "string" || !/^0x[0-9a-f]{40}$/i.test(expectedPayer))) {
    throw new TypeError("expectedPayer must be an EVM address or null.");
  }
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 86400) {
    throw new TypeError("ttlSeconds must be between 60 and 86400.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a fetch-compatible function.");

  const response = await fetchImpl(new URL("/v1/merchant/orders", api), {
    method: "POST",
    headers: {
      authorization: `Bearer ${merchantApiKey}`,
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify({ amountAtomic, expectedPayer, ttlSeconds }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(`Ajolopeso order API returned HTTP ${response.status}.`);
    error.status = response.status;
    error.code = typeof result?.error === "string" ? result.error : "ajolopeso_order_api_error";
    throw error;
  }
  if (!result || !ORDER_ID.test(result.id) || !CUSTOMER_TOKEN.test(result.customerToken) || result.amountAtomic !== amountAtomic) {
    throw new Error("Ajolopeso order API returned an incomplete or mismatched checkout order.");
  }
  if (Number(result.chainId) !== BASE_MAINNET_CHAIN_ID || result.environment !== "production"
    || typeof result.tokenAddress !== "string" || result.tokenAddress.toLowerCase() !== BASE_NATIVE_USDC
    || result.tokenSymbol !== "USDC" || Number(result.tokenDecimals) !== 6) {
    throw new Error("Ajolopeso order does not match the supported Base Mainnet native USDC checkout.");
  }
  if (!["pending", "confirmed", "expired", "cancelled"].includes(result.status)) {
    throw new Error("Ajolopeso order API returned an unsupported order status.");
  }
  let checkoutUrl = null;
  if (result.status === "pending") {
    const buyerUrl = new URL("/", checkout);
    buyerUrl.hash = new URLSearchParams({ orderId: result.id, token: result.customerToken }).toString();
    checkoutUrl = buyerUrl.toString();
  }
  return {
    orderId: result.id,
    status: result.status,
    amountAtomic: result.amountAtomic,
    chainId: result.chainId,
    tokenAddress: result.tokenAddress,
    expiresAt: result.expiresAt,
    replayed: Boolean(result.replayed),
    checkoutUrl,
  };
}
