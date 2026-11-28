import { createServer } from "node:http";
import { Pool } from "pg";
import { createMerchantApi } from "./merchant-api.js";
import { createPostgresStore } from "./postgres-store.js";

const required = ["DATABASE_URL", "ARBITRUM_SEPOLIA_RPC_URL", "CUSTOMER_TOKEN_HMAC_SECRET"];
for (const name of required) {
  if (!process.env[name]) throw new Error(`${name} is required.`);
}

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || "127.0.0.1";
const minConfirmations = Number(process.env.MIN_CONFIRMATIONS || 2);
const maxBodyBytes = 16 * 1024;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_SIZE || 10),
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  ssl: process.env.PG_SSL === "disable" ? false : { rejectUnauthorized: true },
});
const api = createMerchantApi({
  store: createPostgresStore(pool),
  rpcUrl: process.env.ARBITRUM_SEPOLIA_RPC_URL,
  customerTokenSecret: process.env.CUSTOMER_TOKEN_HMAC_SECRET,
  minConfirmations,
  logger: (event) => process.stderr.write(`${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`),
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
  try {
    const method = incoming.method || "GET";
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
    const responseHeaders = Object.fromEntries(response.headers.entries());
    outgoing.writeHead(response.status, responseHeaders);
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    const status = error?.status === 413 ? 413 : 400;
    outgoing.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    outgoing.end(JSON.stringify({ error: status === 413 ? "request_body_too_large" : "invalid_request" }));
  }
});

server.listen(port, host, () => {
  process.stdout.write(`Ajolopeso merchant API listening on ${host}:${port}\n`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
