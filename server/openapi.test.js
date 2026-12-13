import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const specPath = new URL("./openapi.json", import.meta.url);

test("OpenAPI contract is valid JSON and covers the implemented merchant API routes", async () => {
  const spec = JSON.parse(await readFile(specPath, "utf8"));
  assert.equal(spec.openapi, "3.1.0");
  const operations = Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map(method => `${method.toUpperCase()} ${path}`));
  for (const operation of [
    "GET /healthz", "GET /readyz",
    "GET /v1/operations/payment-intake", "POST /v1/operations/payment-intake",
    "POST /v1/merchant/session", "GET /v1/merchant/session", "DELETE /v1/merchant/session",
    "POST /v1/merchant/sessions/revoke-all", "GET /v1/merchant/access-keys", "POST /v1/merchant/access-keys", "DELETE /v1/merchant/access-keys/{keyId}", "GET /v1/merchant/webhooks",
    "GET /v1/merchant/orders", "POST /v1/merchant/orders",
    "GET /v1/public/orders/{orderId}", "POST /v1/public/orders/{orderId}/transactions",
    "POST /v1/public/orders/{orderId}/offline-intents",
    "POST /v1/merchant/orders/{orderId}/cancel", "POST /v1/merchant/orders/{orderId}/fulfillment-grant",
    "GET /v1/merchant/orders/{orderId}/refunds", "POST /v1/merchant/orders/{orderId}/refunds",
    "DELETE /v1/merchant/refunds/{refundId}", "POST /v1/merchant/refunds/{refundId}/transactions",
    "DELETE /v1/merchant/webhooks/{endpointId}", "GET /v1/merchant/webhooks/{endpointId}/deliveries",
    "POST /v1/merchant/webhooks/{endpointId}/deliveries/{deliveryId}/retry",
  ]) assert.ok(operations.includes(operation), `missing documented route ${operation}`);
  assert.equal(spec.components.securitySchemes.buyerOrderToken.scheme, "bearer");
  assert.equal(spec.components.securitySchemes.operationsBearer.scheme, "bearer");
  assert.deepEqual(spec.paths["/v1/operations/payment-intake"].post.security, [{ operationsBearer: [] }]);
  assert.ok(spec.paths["/readyz"].get.responses["200"].content["application/json"].schema.required.includes("paymentControlHealthy"));
  assert.match(spec.info.description, /not evidence of a hosted production service/i);
});
