import { pathToFileURL } from "node:url";

// Run from an operator-controlled scheduler with the scoped credential only.
export async function runRouterReconciliation({ origin, token, fetchImpl = fetch }) {
  let url;
  try { url = new URL(origin); } catch { throw Error("invalid_service_origin"); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw Error("invalid_scheduler_configuration");
  const results = [];
  // At most two calls per tick. Schedule once per minute to stay within 120/hour.
  for (let i = 0; i < 2; i++) {
    let response, body;
    try {
      response = await fetchImpl(new URL("/v1/automation/router-reconciliation", url), { method: "POST", redirect: "error",
        signal: AbortSignal.timeout(30000), headers: { authorization: `Bearer ${token}` } });
      body = await response.json();
    } catch { throw Error("router_reconciliation_unavailable"); }
    if (!response.ok || !["not_configured", "caught_up", "scanned", "processed"].includes(body?.state)) {
      throw Error("router_reconciliation_failed");
    }
    results.push(body.state);
    if (body.state !== "processed" && body.state !== "scanned") break;
  }
  return { checkedAt: new Date().toISOString(), states: results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runRouterReconciliation({ origin: process.env.AJOLPESO_SERVICE_ORIGIN,
      token: process.env.AJOLPESO_ROUTER_RECONCILIATION_TOKEN });
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch {
    process.stderr.write("Router reconciliation failed; inspect the authenticated operations status.\n");
    process.exitCode = 1;
  }
}
