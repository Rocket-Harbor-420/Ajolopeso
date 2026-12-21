const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const HASH = /^0x[0-9a-f]{64}$/i;

/** Server-only client. It never signs, sends or accepts wallet secrets. */
export function createProductionMerchantClient({ apiOrigin, apiKey, fetchImpl = globalThis.fetch }) {
  let origin;
  try { origin = new URL(apiOrigin); } catch { throw new TypeError("Invalid API origin."); }
  const local = origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if ((!local && origin.protocol !== "https:") || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) throw new TypeError("Use a clean HTTPS API origin.");
  if (typeof apiKey !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(apiKey)) throw new TypeError("Invalid merchant API key.");
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");

  async function request(path, { body, idempotencyKey } = {}) {
    let response;
    try {
      response = await fetchImpl(new URL(path, origin), {
        method: body === undefined ? "GET" : "POST",
        headers: { authorization: "Bearer " + apiKey,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: "error", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(15000),
      });
    } catch { throw new Error("Merchant API unavailable. Check order status before retrying."); }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error("Merchant API rejected the request (HTTP " + response.status + ").");
      error.status = response.status;
      error.code = typeof data?.error === "string" && /^[a-z0-9_]{1,80}$/.test(data.error) ? data.error : "api_error";
      throw error;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid merchant API response.");
    return data;
  }
  function orderFilters({ query, status, paymentState, from, to, ...unknown }) {
    if (Object.keys(unknown).length) throw new TypeError("Unknown order filter.");
    if (query != null && !UUID.test(query) && !HASH.test(query)) throw new TypeError("Query must be an order ID or transaction hash.");
    if (status != null && !["pending", "confirmed", "cancelled", "expired"].includes(status)) throw new TypeError("Invalid order status.");
    if (paymentState != null && !["pending", "in_review", "confirmed", "expired", "cancelled", "refund_requested", "refunded"].includes(paymentState)) throw new TypeError("Invalid payment state.");
    for (const value of [from, to]) {
      if (value != null && (typeof value !== "string" || !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString() !== value)) throw new TypeError("Use an ISO UTC timestamp with milliseconds.");
    }
    if (from && to && from >= to) throw new TypeError("The end must follow the start.");
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q: query, status, paymentState, from, to })) {
      if (value != null) params.set(key, value);
    }
    return params;
  }

  function id(value) {
    if (!UUID.test(value || "")) throw new TypeError("Invalid order or refund ID.");
    return value;
  }
  return Object.freeze({
    createOrder({ amountAtomic, expectedPayer, description, ttlSeconds = 900, idempotencyKey }) {
      if (typeof amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(amountAtomic) ||
          BigInt(amountAtomic) >= 2n ** 256n) throw new TypeError("Invalid atomic USDC amount.");
      if (expectedPayer != null && (!ADDRESS.test(expectedPayer) || /^0x0{40}$/i.test(expectedPayer))) throw new TypeError("Invalid payer address.");
      if (description != null && (typeof description !== "string" || /[\u0000-\u001f\u007f]/.test(description) || !description.trim() || description.trim().length > 160)) throw new TypeError("Invalid public order description.");
      if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 86400) throw new TypeError("Invalid order TTL.");
      if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey || "")) throw new TypeError("A stable idempotency key is required.");
      return request("/v1/merchant/orders", { idempotencyKey, body: { amountAtomic, ttlSeconds,
        ...(expectedPayer ? { expectedPayer } : {}), ...(description == null ? {} : { description: description.trim() }) } });
    },
    listOrders({ limit = 100, offset = 0, ...filters } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw new TypeError("Invalid pagination.");
      const params = orderFilters(filters);
      params.set("limit", String(limit)); params.set("offset", String(offset));
      return request("/v1/merchant/orders?" + params);
    },
    exportOrders({ limit = 5000, ...filters } = {}) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw new TypeError("Invalid export limit.");
      const params = orderFilters(filters); params.set("limit", String(limit));
      return request("/v1/merchant/orders/export.json?" + params);
    },
    accountingReport() { return request("/v1/merchant/accounting"); },
    appendAccountingEntry(entry, idempotencyKey) {
      if (!entry || typeof entry !== "object" || !["receipt","expense"].includes(entry.entryType) ||
          !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey || "")) throw new TypeError("A valid entry and stable idempotency key are required.");
      return request("/v1/merchant/accounting/entries", { idempotencyKey, body: entry });
    },
    listStaff() { return request("/v1/merchant/staff"); },
    createStaff(label, role) {
      if (typeof label !== "string" || label.trim().length < 2 || label.trim().length > 80 ||
          !["viewer","analyst","operator"].includes(role)) throw new TypeError("Invalid staff label or role.");
      return request("/v1/merchant/staff", { body: { label, role } });
    },
    rotateStaff(staffId) { return request("/v1/merchant/staff/" + id(staffId) + "/rotate", { body: {} }); },
    revokeStaff(staffId) { return request("/v1/merchant/staff/" + id(staffId) + "/revoke", { body: {} }); },
    requestFullRefund(orderId) { return request("/v1/merchant/refunds", { body: { orderId: id(orderId) } }); },
    listRefunds() { return request("/v1/merchant/refunds"); },
    verifyRefund(refundId, transactionHash, merchantAuthorization) {
      if (!HASH.test(transactionHash || "") || !/^0x[0-9a-f]{130}$/i.test(merchantAuthorization || "")) throw new TypeError("A transaction hash and separate EIP-191 authorization are required.");
      return request("/v1/merchant/refunds/" + id(refundId) + "/verify", { body: { transactionHash, payerAuthorization: merchantAuthorization } });
    },
  });
}
