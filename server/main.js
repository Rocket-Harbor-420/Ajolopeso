import { createServer } from "node:http";
import { Pool } from "pg";
import { postgresConnectionOptions } from "./postgres-connection.js";
import { createMerchantApi } from "./merchant-api.js";
import { createPostgresStore } from "./postgres-store.js";
import { resolvePaymentRuntimeConfig } from "./payment-runtime-config.js";
import { createHttpMetrics, metricsResponse } from "./metrics.js";
import { loadRuntimeSecretFiles } from "./runtime-secret-files.js";
import { merchantWebAsset } from "./merchant-web-assets.js";

await loadRuntimeSecretFiles();

const required = ["DATABASE_URL", "CUSTOMER_TOKEN_HMAC_SECRET"];
for (const name of required) {
  if (!process.env[name]) throw new Error(`${name} is required.`);
}

const { mode: paymentMode, networkRegistry, rpcUrls, minConfirmations, paymentsPaused } = resolvePaymentRuntimeConfig(process.env);
if (paymentMode === "production" && Buffer.byteLength(process.env.OPERATIONS_BEARER_TOKEN || "", "utf8") < 32) {
  throw new Error("Production mode requires OPERATIONS_BEARER_TOKEN with at least 32 bytes for the persisted payment-intake control.");
}

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || "127.0.0.1";
const maxBodyBytes = 16 * 1024;
const pool = new Pool({
  ...postgresConnectionOptions(),
  max: Number(process.env.PG_POOL_SIZE || 10),
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});
const httpMetrics = createHttpMetrics();
const api = createMerchantApi({
  store: createPostgresStore(pool),
  rpcUrls,
  networkRegistry,
  paymentMode,
  paymentsPaused,
  routerConfig: (process.env.BASE_USDC_ROUTER_ADDRESS || process.env.BASE_USDC_ROUTER_RUNTIME_SHA256) ? {
    address: process.env.BASE_USDC_ROUTER_ADDRESS,
    runtimeSha256: process.env.BASE_USDC_ROUTER_RUNTIME_SHA256,
  } : null,
  operationsBearerToken: process.env.OPERATIONS_BEARER_TOKEN || null,
  customerTokenSecret: process.env.CUSTOMER_TOKEN_HMAC_SECRET,
  minConfirmations,
  logger: (event) => process.stderr.write(`${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`),
  onPaymentVerification: (event) => httpMetrics.observePaymentVerification(event),
});

async function readBody(incoming) {
  const chunks = [];
  let size = 0;
  for await (const chunk of incoming) {
    size += chunk.length;
    if (size > maxBodyBytes) throw Object.assign(new Error("request_body_too_large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (incoming, outgoing) => {
  const startedAt = performance.now();
  const method = (incoming.method || "GET").toUpperCase();
  let requestPath = "/unmatched";
  try {
    requestPath = new URL(incoming.url || "/", "http://localhost").pathname;
    const asset = await merchantWebAsset(method, requestPath);
    if (asset) {
      outgoing.writeHead(asset.status, Object.fromEntries(asset.headers.entries()));
      outgoing.end(Buffer.from(await asset.arrayBuffer()));
      return;
    }
    if (requestPath === "/metrics" && method === "GET") {
      const response = metricsResponse(httpMetrics, process.env.METRICS_BEARER_TOKEN, incoming.headers.authorization);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) value.forEach((entry) => headers.append(name, entry));
      else if (value !== undefined) headers.set(name, value);
    }
    const body = method === "GET" || method === "HEAD" ? undefined : await readBody(incoming);
    const request = new Request(new URL(incoming.url || "/", `http://${headers.get("host") || "localhost"}`), {
      method,
      headers,
      ...(body?.length ? { body } : {}),
    });
    const response = await api(request);
    httpMetrics.observe({ method, pathname: requestPath, status: response.status, durationSeconds: (performance.now() - startedAt) / 1000 });
    const responseHeaders = Object.fromEntries(response.headers.entries());
    outgoing.writeHead(response.status, responseHeaders);
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    const status = error?.status === 413 ? 413 : 400;
    httpMetrics.observe({ method, pathname: requestPath, status, durationSeconds: (performance.now() - startedAt) / 1000 });
    outgoing.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    outgoing.end(JSON.stringify({ error: status === 413 ? "request_body_too_large" : "invalid_request" }));
  }
});

server.listen(port, host, () => {
  process.stdout.write(`Ajolopeso merchant API listening on ${host}:${port} (${paymentMode}; persisted payment-intake control enabled)\n`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
