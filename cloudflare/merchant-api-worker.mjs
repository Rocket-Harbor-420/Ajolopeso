import { Client } from "pg";
import { createMerchantApi } from "../server/merchant-api.js";
import { createPostgresStore } from "../server/postgres-store.js";
import { resolvePaymentRuntimeConfig } from "../server/payment-runtime-config.js";

function noStoreJson(body, status) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

// An unconfigured router stays disabled. Reject partial configuration rather
// than silently falling back to direct transfers.
export function resolveWorkerRouterConfig(env, paymentMode) {
  const address = env.BASE_USDC_ROUTER_ADDRESS;
  const runtimeSha256 = env.BASE_USDC_ROUTER_RUNTIME_SHA256;
  if (address === undefined && runtimeSha256 === undefined) return null;
  if (paymentMode !== "production" || typeof address !== "string" ||
      !/^0x[0-9a-f]{40}$/i.test(address) || /^0x0{40}$/i.test(address) ||
      typeof runtimeSha256 !== "string" || !/^[0-9a-f]{64}$/.test(runtimeSha256)) {
    throw new Error("Invalid production router configuration.");
  }
  return { address, runtimeSha256 };
}

/**
 * A node-postgres compatible facade for one Worker invocation.
 * Hyperdrive owns the cross-request connection pool. Direct queries reuse one
 * client for this request; explicit transactions get a separate pinned Client.
 */
export function createRequestScopedPostgresPool({ ClientCtor = Client, connectionString, waitUntil }) {
  if (typeof ClientCtor !== "function") throw new TypeError("ClientCtor must be a PostgreSQL Client constructor.");
  if (typeof connectionString !== "string" || !/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    throw new TypeError("A Hyperdrive PostgreSQL connection string is required.");
  }

  const clients = new Set();
  const closing = new Set();
  let primaryClientPromise;

  async function openClient() {
    const client = new ClientCtor({ connectionString });
    await client.connect();
    clients.add(client);
    return client;
  }

  function closeClient(client) {
    if (!clients.delete(client)) return;
    const promise = Promise.resolve().then(() => client.end()).catch(() => {});
    closing.add(promise);
    promise.then(() => closing.delete(promise));
    if (typeof waitUntil === "function") {
      try { waitUntil(promise); } catch {}
    }
  }

  function primaryClient() {
    if (!primaryClientPromise) primaryClientPromise = openClient();
    return primaryClientPromise;
  }

  return Object.freeze({
    async query(...args) {
      const client = await primaryClient();
      return client.query(...args);
    },
    async connect() {
      const client = await openClient();
      return Object.freeze({
        query: (...args) => client.query(...args),
        release: () => closeClient(client),
      });
    },
    async end() {
      for (const client of [...clients]) closeClient(client);
      await Promise.all([...closing]);
    },
  });
}

export function createMerchantWorker({
  ClientCtor = Client,
  apiFactory = createMerchantApi,
  configResolver = resolvePaymentRuntimeConfig,
} = {}) {
  return Object.freeze({
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/healthz") {
        return noStoreJson({ ok: true, runtime: "cloudflare-workers" }, 200);
      }

      try {
        if (!env?.HYPERDRIVE?.connectionString) {
          return noStoreJson({ error: "production_database_unavailable" }, 503);
        }
        if (typeof env.CUSTOMER_TOKEN_HMAC_SECRET !== "string" || Buffer.byteLength(env.CUSTOMER_TOKEN_HMAC_SECRET, "utf8") < 32) {
          return noStoreJson({ error: "runtime_configuration_unavailable" }, 503);
        }

        const paymentConfig = configResolver(env);
        const routerConfig = resolveWorkerRouterConfig(env, paymentConfig.mode);
        // The operator must verify the actual Hyperdrive cache configuration.
        if (paymentConfig.mode === "production" && env.HYPERDRIVE_CACHE_DISABLED !== "true") {
          return noStoreJson({ error: "database_cache_configuration_unverified" }, 503);
        }
        if (paymentConfig.mode === "production" && Buffer.byteLength(env.OPERATIONS_BEARER_TOKEN || "", "utf8") < 32) {
          return noStoreJson({ error: "runtime_configuration_unavailable" }, 503);
        }

        const pool = createRequestScopedPostgresPool({
          ClientCtor,
          connectionString: env.HYPERDRIVE.connectionString,
          waitUntil: ctx?.waitUntil?.bind(ctx),
        });
        const store = createPostgresStore(pool);
        const api = apiFactory({
          store,
          rpcUrls: paymentConfig.rpcUrls,
          networkRegistry: paymentConfig.networkRegistry,
          paymentMode: paymentConfig.mode,
          paymentsPaused: paymentConfig.paymentsPaused,
          operationsBearerToken: env.OPERATIONS_BEARER_TOKEN || null,
          customerTokenSecret: env.CUSTOMER_TOKEN_HMAC_SECRET,
          minConfirmations: paymentConfig.minConfirmations,
          routerConfig,
          logger: (event) => console.log(JSON.stringify({ service: "ajolopeso-merchant-api", ...event })),
          onPaymentVerification: (event) => console.log(JSON.stringify({ service: "ajolopeso-merchant-api", type: "payment_verification", ...event })),
        });
        try {
          return await api(request);
        } finally {
          await pool.end();
        }
      } catch {
        return noStoreJson({ error: "merchant_api_unavailable" }, 503);
      }
    },
  });
}

export default createMerchantWorker();
