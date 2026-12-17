import { fileURLToPath } from "node:url";
import path from "node:path";
import { serviceOrigin } from "../../scripts/monitor-production.mjs";

// The merchant candidate exposes a different readiness schema from the Node API.
// Each invocation performs one readiness request. It never retries or opens payments.
export async function checkMerchantCandidate({ origin, expectActive = false, local = false, fetchImpl = fetch }) {
  const base = serviceOrigin(origin, local);
  async function read(route) {
    try {
      const response = await fetchImpl(base + route, {
        method: "GET", redirect: "error", cache: "no-store",
        headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000),
      });
      let body;
      try { body = await response.json(); } catch { body = null; }
      return { status: response.status, body };
    } catch { return { status: null, body: null }; }
  }
  const [live, ready] = await Promise.all([read("/healthz"), read("/readyz")]);
  const b = ready.body;
  const checks = {
    liveness: live.status === 200 && live.body?.ok === true,
    readiness: ready.status === 200 && b?.ok === true,
    network: b?.paymentMode === "production" && b?.chainId === 8453 && b?.token === "USDC",
    database: b?.databaseHealthy === true && b?.orderSchemaReady === true && b?.pilotSchemaReady === true,
    controls: b?.paymentControlHealthy === true && b?.secretsConfigured === true &&
      b?.backupStorageConfigured === true && b?.confirmationPolicyConfigured === true,
    intake: b?.paymentsPaused === !expectActive && b?.paymentIntakeOpen === expectActive,
    rpc: Number.isSafeInteger(b?.rpcChecks) && b.rpcChecks >= 2 &&
      b.rpcEndpointsHealthy === b.rpcChecks && Array.isArray(b.rpcDiagnostics) &&
      b.rpcDiagnostics.length === b.rpcChecks && b.rpcDiagnostics.every(d => d?.healthy === true),
  };
  return {
    timestamp: new Date().toISOString(), ok: Object.values(checks).every(Boolean),
    expected: expectActive ? "active" : "paused",
    http: { live: live.status, ready: ready.status }, checks,
    rpc: {
      configured: Number.isSafeInteger(b?.rpcChecks) ? b.rpcChecks : null,
      healthy: Number.isSafeInteger(b?.rpcEndpointsHealthy) ? b.rpcEndpointsHealthy : null,
      rateLimited: Array.isArray(b?.rpcDiagnostics)
        ? b.rpcDiagnostics.filter(d => Object.values(d?.failures || {}).includes("http_429")).length : null,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const i = args.indexOf("--url");
    if (i < 0 || !args[i + 1] || args.filter(a => a === "--url").length !== 1 ||
        args.some((a, n) => n !== i + 1 && !["--url", "--local", "--expect-active"].includes(a))) {
      throw new Error("usage");
    }
    const result = await checkMerchantCandidate({
      origin: args[i + 1], local: args.includes("--local"), expectActive: args.includes("--expect-active"),
    });
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } catch {
    console.error("usage: --url https://service.example [--expect-active] [--local]");
    process.exitCode = 2;
  }
}
