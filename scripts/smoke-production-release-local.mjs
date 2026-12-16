import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { verifyRelease } from "./stage-production-release.mjs";

// Local packaging smoke only. The database is in memory, intake stays paused,
// and RPC endpoints are loopback ports that cannot access a blockchain.
const directory = process.argv[2] && path.resolve(process.argv[2]);
if (!directory) throw new Error("Pass a staged release directory.");
await verifyRelease(directory);

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

const dbPort = await freePort();
let apiPort = await freePort();
while (apiPort === dbPort) apiPort = await freePort();
const db = new PGlite();
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: dbPort, maxConnections: 4 });
const env = { ...process.env, NODE_ENV: "test", HOST: "127.0.0.1", PORT: String(apiPort),
  DATABASE_URL: `postgres://local:local@127.0.0.1:${dbPort}/postgres`, PG_SSL: "disable",
  PAYMENT_MODE: "production", PRODUCTION_PAYMENTS_ENABLED: "true", PAYMENTS_PAUSED: "true",
  MIN_CONFIRMATIONS: "12", CUSTOMER_TOKEN_HMAC_SECRET: randomBytes(32).toString("hex"),
  OPERATIONS_BEARER_TOKEN: randomBytes(32).toString("hex"),
  BASE_MAINNET_RPC_URL: "https://127.0.0.1:1", BASE_MAINNET_RPC_FALLBACK_URL: "https://127.0.0.1:2" };
for (const key of Object.keys(env)) if (key.endsWith("_FILE")) delete env[key];
let api;
function child(script) {
  return spawn(process.execPath, [script], { cwd: directory, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
}
try {
  await socket.start();
  const migration = child("server/migrate.js");
  migration.stdout.resume(); migration.stderr.resume();
  const migrationCode = await new Promise((resolve, reject) => {
    migration.once("error", reject);
    migration.once("exit", resolve);
  });
  if (migrationCode !== 0) throw new Error(`Local migration failed (${migrationCode}).`);
  api = child("server/main.js");
  api.stdout.resume(); api.stderr.resume();
  let live = false;
  for (let i = 0; i < 100 && api.exitCode === null; i++) {
    try { live = (await fetch(`http://127.0.0.1:${apiPort}/healthz`, { signal: AbortSignal.timeout(1000) })).ok; } catch {}
    if (live) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!live) throw new Error("Local API did not become live.");
  const readiness = await fetch(`http://127.0.0.1:${apiPort}/readyz`, { signal: AbortSignal.timeout(10000) });
  const body = await readiness.json();
  if (readiness.status !== 503 || !body.databaseHealthy || !body.paymentsPaused) {
    throw new Error("Local readiness did not fail closed with a healthy database and paused intake.");
  }
  console.log(JSON.stringify({ migration: "passed", liveness: "passed", databaseHealthy: true,
    paused: true, unavailableRpcFailsReadiness: true, productionActivated: false }));
} finally {
  if (api && api.exitCode === null) {
    api.kill();
    await new Promise(resolve => api.once("exit", resolve));
  }
  await socket.stop();
  await db.close();
}
