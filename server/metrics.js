import { timingSafeEqual } from "node:crypto";

const BUCKETS = Object.freeze([0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]);
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]);
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const PAYMENT_OUTCOMES = new Set(["confirmed", "pending", "rpc_unavailable", "duplicate", "rejected"]);
const PAYMENT_CHAIN_IDS = new Set([1, 10, 56, 97, 137, 1952, 8453, 80002, 42161, 421614, 84532, 11155111, 5042002]);

export function normalizeMetricRoute(pathname) {
  if (typeof pathname !== "string") return "/unmatched";
  if (pathname === "/healthz" || pathname === "/readyz") return pathname;
  if (/^\/v1\/merchant\/session\/?$/.test(pathname)) return "/v1/merchant/session";
  if (/^\/v1\/merchant\/sessions\/revoke-all\/?$/.test(pathname)) return "/v1/merchant/sessions/revoke-all";
  if (/^\/v1\/merchant\/orders\/?$/.test(pathname)) return "/v1/merchant/orders";
  if (new RegExp(`^/v1/public/orders/${UUID}/?$`).test(pathname)) return "/v1/public/orders/:orderId";
  if (new RegExp(`^/v1/public/orders/${UUID}/transactions/?$`).test(pathname)) return "/v1/public/orders/:orderId/transactions";
  if (new RegExp(`^/v1/public/orders/${UUID}/offline-intents/?$`).test(pathname)) return "/v1/public/orders/:orderId/offline-intents";
  if (new RegExp(`^/v1/merchant/orders/${UUID}/(cancel|refunds|fulfillment-grant)/?$`).test(pathname)) {
    return pathname.replace(new RegExp(UUID, "i"), ":orderId").replace(/\/$/, "");
  }
  if (new RegExp(`^/v1/merchant/refunds/${UUID}(/transactions)?/?$`).test(pathname)) {
    return pathname.replace(new RegExp(UUID, "i"), ":refundId").replace(/\/$/, "");
  }
  if (/^\/v1\/merchant\/webhooks\/?$/.test(pathname)) return "/v1/merchant/webhooks";
  if (new RegExp(`^/v1/merchant/webhooks/${UUID}/deliveries(/${UUID}/retry)?/?$`).test(pathname)) {
    return pathname.replace(new RegExp(UUID, "i"), ":endpointId").replace(new RegExp(UUID, "i"), ":deliveryId").replace(/\/$/, "");
  }
  return "/unmatched";
}

function quote(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function createHttpMetrics() {
  const observations = new Map();
  const paymentVerifications = new Map();
  function labels(method, route, status) {
    return `${quote(method)},${quote(route)},${quote(status)}`;
  }

  function observe({ method, pathname, status, durationSeconds }) {
    const safeMethod = METHODS.has(method) ? method : "OTHER";
    const route = normalizeMetricRoute(pathname);
    const safeStatus = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 500;
    const duration = Number.isFinite(durationSeconds) && durationSeconds >= 0 ? durationSeconds : 0;
    const key = labels(safeMethod, route, safeStatus);
    let row = observations.get(key);
    if (!row) {
      row = { method: safeMethod, route, status: safeStatus, count: 0, sum: 0, buckets: new Array(BUCKETS.length).fill(0) };
      observations.set(key, row);
    }
    row.count += 1;
    row.sum += duration;
    for (let i = 0; i < BUCKETS.length; i += 1) if (duration <= BUCKETS[i]) row.buckets[i] += 1;
  }

  function render() {
    const lines = [
      "# HELP ajolopeso_http_requests_total Total HTTP requests handled by the API process.",
      "# TYPE ajolopeso_http_requests_total counter",
    ];
    for (const row of observations.values()) {
      const base = `method=${quote(row.method)},route=${quote(row.route)},status=${quote(row.status)}`;
      lines.push(`ajolopeso_http_requests_total{${base}} ${row.count}`);
    }
    lines.push(
      "# HELP ajolopeso_http_request_duration_seconds HTTP handler duration in seconds.",
      "# TYPE ajolopeso_http_request_duration_seconds histogram",
    );
    for (const row of observations.values()) {
      const base = `method=${quote(row.method)},route=${quote(row.route)},status=${quote(row.status)}`;
      for (let i = 0; i < BUCKETS.length; i += 1) {
        lines.push(`ajolopeso_http_request_duration_seconds_bucket{${base},le=${quote(BUCKETS[i])}} ${row.buckets[i]}`);
      }
      lines.push(`ajolopeso_http_request_duration_seconds_bucket{${base},le="+Inf"} ${row.count}`);
      lines.push(`ajolopeso_http_request_duration_seconds_sum{${base}} ${row.sum}`);
      lines.push(`ajolopeso_http_request_duration_seconds_count{${base}} ${row.count}`);
    }
    lines.push(
      "# HELP ajolopeso_payment_verifications_total Merchant ERC-20 receipt verification outcomes.",
      "# TYPE ajolopeso_payment_verifications_total counter",
    );
    for (const [key, count] of paymentVerifications) {
      lines.push(`ajolopeso_payment_verifications_total{${key}} ${count}`);
    }
    return `${lines.join("\n")}\n`;
  }

  function observePaymentVerification({ chainId, outcome }) {
    const numericChainId = Number(chainId);
    const safeChainId = Number.isSafeInteger(numericChainId) && PAYMENT_CHAIN_IDS.has(numericChainId) ? numericChainId : "other";
    const safeOutcome = PAYMENT_OUTCOMES.has(outcome) ? outcome : "rejected";
    const key = `chain_id=${quote(safeChainId)},outcome=${quote(safeOutcome)}`;
    paymentVerifications.set(key, (paymentVerifications.get(key) || 0) + 1);
  }

  return Object.freeze({ observe, observePaymentVerification, render });
}

export function metricsResponse(metrics, configuredToken, presentedAuthorization) {
  if (typeof configuredToken !== "string" || configuredToken.length < 32 || typeof presentedAuthorization !== "string") {
    return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const expected = Buffer.from(`Bearer ${configuredToken}`);
  const actual = Buffer.from(presentedAuthorization);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  return new Response(metrics.render(), {
    status: 200,
    headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" },
  });
}
