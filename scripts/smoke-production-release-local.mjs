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
  PAYMENT_MODE: "testnet", PAYMENTS_PAUSED: "true",
  ARBITRUM_SEPOLIA_RPC_URL: "https://127.0.0.1:1", CUSTOMER_TOKEN_HMAC_SECRET: randomBytes(32).toString("hex"),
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
  const origin = `http://127.0.0.1:${apiPort}`;
  for (const [entry, target] of [["/merchant", "/products/merchant-toolkit/dashboard/index.html"],
    ["/checkout", "/products/merchant-toolkit/checkout/index.html"]]) {
    const redirect = await fetch(origin + entry, { redirect: "manual" });
    if (redirect.status !== 302 || redirect.headers.get("location") !== target) throw new Error("Browser entry redirect failed.");
  }
  const publicAssets = ["dashboard/index.html", "dashboard/style.css", "dashboard/dashboard-config.js", "dashboard/dashboard.js",
    "checkout/index.html", "checkout/style.css", "checkout/checkout-config.js", "checkout/checkout.js", "checkout/checkout-helpers.js", "checkout/checkout-i18n.js"]
    .map(name => `/products/merchant-toolkit/${name}`).concat(["/sdk/payment-authorization.js", "/sdk/vendor/qrcode-generator.mjs"]);
  for (const asset of publicAssets) {
    const response = await fetch(origin + asset);
    if (response.status !== 200 || !response.headers.get("content-security-policy") || !(await response.arrayBuffer()).byteLength) {
      throw new Error(`Staged browser asset unavailable: ${asset}`);
    }
  }
  const privateFile = await fetch(origin + "/server/main.js");
  if (privateFile.status !== 404) throw new Error("Private server source must not be served.");
  const readiness = await fetch(`http://127.0.0.1:${apiPort}/readyz`, { signal: AbortSignal.timeout(10000) });
  const body = await readiness.json();
  if (readiness.status !== 503 || !body.databaseHealthy || !body.paymentsPaused) {
    throw new Error("Local readiness did not fail closed with a healthy database and paused intake.");
  }
  console.log(JSON.stringify({ migration: "passed", liveness: "passed", databaseHealthy: true,
    paused: true, browserAssetsServed: publicAssets.length, privateSourceExposed: false,
    unavailableRpcFailsReadiness: true, productionActivated: false, transport: "isolated-testnet-plaintext-database" }));
} finally {
  if (api && api.exitCode === null) {
    api.kill();
    await new Promise(resolve => api.once("exit", resolve));
  }
  await socket.stop();
  await db.close();
}
