const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CUSTOMER_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TX_HASH = /^0x[0-9a-f]{64}$/i;

export class MerchantCheckoutError extends Error {
  constructor(message, { status = 0, code = "checkout_request_failed", requestId = null } = {}) {
    super(message);
    this.name = "MerchantCheckoutError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

function normalizeApiBaseUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError("apiBaseUrl must be an absolute HTTPS URL."); }
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !localHttp) throw new TypeError("apiBaseUrl must use HTTPS outside local development.");
  if (url.username || url.password || url.search || url.hash) throw new TypeError("apiBaseUrl cannot contain credentials, query parameters, or a fragment.");
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/`;
  return url;
}

/** Public buyer capability client. It never accepts merchant API keys or signs transactions. */
export function createMerchantCheckoutClient({ apiBaseUrl, orderId, customerToken, fetchImpl = globalThis.fetch }) {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  if (!ORDER_ID.test(orderId || "")) throw new TypeError("orderId must be a valid merchant order UUID.");
  if (!CUSTOMER_TOKEN.test(customerToken || "")) throw new TypeError("customerToken is malformed.");
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");
  const path = `v1/public/orders/${encodeURIComponent(orderId)}`;

  async function request(suffix = "", body) {
    let response;
    try {
      response = await fetchImpl(new URL(`${path}${suffix}`, base), {
        method: body === undefined ? "GET" : "POST",
        headers: {
          authorization: `Bearer ${customerToken}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        credentials: "omit",
        redirect: "error",
      });
    } catch {
      throw new MerchantCheckoutError("Could not reach the merchant payment service.");
    }
    let payload;
    try { payload = await response.json(); } catch { payload = null; }
    if (!response.ok) {
      throw new MerchantCheckoutError("The merchant payment service rejected the request.", {
        status: response.status,
        code: typeof payload?.error === "string" ? payload.error : "checkout_request_failed",
        requestId: typeof payload?.requestId === "string" ? payload.requestId : null,
      });
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new MerchantCheckoutError("The merchant payment service returned an invalid response.", { status: response.status, code: "invalid_checkout_response" });
    }
    return payload;
  }

  return Object.freeze({
    getOrder() { return request(); },
    submitTransaction(transactionHash, payerAuthorization) {
      if (typeof transactionHash !== "string" || !TX_HASH.test(transactionHash)) throw new TypeError("transactionHash must be a 32-byte EVM transaction hash.");
      if (payerAuthorization !== undefined && (typeof payerAuthorization !== "string" || !/^0x[0-9a-f]{130}$/i.test(payerAuthorization))) {
        throw new TypeError("payerAuthorization must be a 65-byte EIP-191 signature.");
      }
      return request("/transactions", { transactionHash: transactionHash.toLowerCase(), ...(payerAuthorization ? { payerAuthorization } : {}) });
    },
  });
}
