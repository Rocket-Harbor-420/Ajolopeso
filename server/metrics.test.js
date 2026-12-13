import assert from "node:assert/strict";
import test from "node:test";
import { createHttpMetrics, metricsResponse, normalizeMetricRoute } from "./metrics.js";

const uuid = "01234567-89ab-4cde-8fab-0123456789ab";

test("normalizes routes to bounded labels without order or delivery IDs", () => {
  assert.equal(normalizeMetricRoute(`/v1/public/orders/${uuid}/transactions`), "/v1/public/orders/:orderId/transactions");
  assert.equal(normalizeMetricRoute(`/v1/merchant/webhooks/${uuid}/deliveries/${uuid}/retry`), "/v1/merchant/webhooks/:endpointId/deliveries/:deliveryId/retry");
  assert.equal(normalizeMetricRoute("/unexpected/private/value"), "/unmatched");
});

test("records counters and cumulative latency histogram without high-cardinality labels", () => {
  const metrics = createHttpMetrics();
  metrics.observe({ method: "GET", pathname: `/v1/public/orders/${uuid}/transactions`, status: 202, durationSeconds: 0.02 });
  metrics.observe({ method: "GET", pathname: `/v1/public/orders/${uuid}/transactions`, status: 202, durationSeconds: 0.5 });
  const output = metrics.render();
  assert.match(output, /ajolopeso_http_requests_total\{method="GET",route="\/v1\/public\/orders\/:orderId\/transactions",status="202"\} 2/);
  assert.match(output, /le="0\.025"\} 1/);
  assert.match(output, /le="\+Inf"\} 2/);
  assert.doesNotMatch(output, new RegExp(uuid, "i"));
});

test("tracks bounded payment-verification outcomes by allowlisted network", () => {
  const metrics = createHttpMetrics();
  metrics.observePaymentVerification({ chainId: 8453, outcome: "confirmed" });
  metrics.observePaymentVerification({ chainId: 8453, outcome: "pending" });
  metrics.observePaymentVerification({ chainId: 999999, outcome: "attacker-controlled-label" });
  const output = metrics.render();
  assert.match(output, /ajolopeso_payment_verifications_total\{chain_id="8453",outcome="confirmed"\} 1/);
  assert.match(output, /ajolopeso_payment_verifications_total\{chain_id="8453",outcome="pending"\} 1/);
  assert.match(output, /chain_id="other",outcome="rejected"/);
  assert.doesNotMatch(output, /attacker-controlled-label/);
});

test("metrics endpoint stays hidden without a strong configured bearer token", async () => {
  const metrics = createHttpMetrics();
  const token = "x".repeat(40);
  assert.equal((await metricsResponse(metrics, undefined, `Bearer ${token}`)).status, 404);
  assert.equal((await metricsResponse(metrics, token, "Bearer wrong-token" )).status, 404);
  assert.equal((await metricsResponse(metrics, token, `Bearer ${token}`)).status, 200);
});
