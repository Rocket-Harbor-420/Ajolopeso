import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { preflightCoordinatorLaunch } from "./preflight-ajop-coordinator-launch.mjs";
import { verifyLaunchQuote } from "../docs/launch/verify-ajop-launch-quote.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const readJson = path => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const assets = new Map([
  ["/", ["scripts/ajop-ledger-review.html", "text/html; charset=utf-8"]],
  ["/client.js", ["scripts/ajop-ledger-review-client.js", "text/javascript; charset=utf-8"]]
]);

export function isLocalReviewRequest(headers, port, method, path) {
  const host = "127.0.0.1:" + port;
  if (headers.host !== host || (headers.origin && headers.origin !== "http://" + host)) return false;
  if (headers["sec-fetch-site"] && !["same-origin", "none"].includes(headers["sec-fetch-site"])) return false;
  if (method === "GET" && (assets.has(path) || path === "/current")) return true;
  return method === "POST" && path === "/quote" && headers.origin === "http://" + host &&
    headers["x-ajop-review"] === "1";
}

// This server has no signing keys, wallet transport, or transaction submission RPC.
export function createReviewServer({ decisions, evidence, urls, preflight = preflightCoordinatorLaunch, now = Date.now }) {
  let quote;
  let pending;
  const publicQuote = () => {
    if (!quote) throw Error("Prepare a quote first.");
    const verified = verifyLaunchQuote(quote, decisions, evidence.coordinator, now());
    if (verified.fundingShortfallWei !== "0") throw Error("Insufficient funds.");
    return { quote, verified, config: decisions.launchConfig };
  };
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    const port = server.address()?.port;
    const path = req.url;
    if (!port || !isLocalReviewRequest(req.headers, port, req.method, path)) return send(403, { error: "Local same-origin requests only." });
    try {
      if (assets.has(path)) {
        const [file, type] = assets.get(path);
        res.writeHead(200, { "Content-Type": type });
        return res.end(readFileSync(resolve(root, file)));
      }
      if (path === "/quote") {
        if (!pending) {
          quote = undefined;
          pending = preflight({ coordinator: evidence.coordinator, operator: decisions.coordinatorOperator,
            config: decisions.launchConfig, evidence, urls }).then(result => {
              verifyLaunchQuote(result, decisions, evidence.coordinator, now());
              quote = result;
            }).finally(() => { pending = undefined; });
        }
        await pending;
      }
      return send(200, publicQuote());
    } catch (error) {
      return send(409, { error: error.message });
    }
  });
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const decisions = readJson("docs/launch/ajop-launch-approved-20261221.json");
  const evidence = readJson("docs/launch/coordinator-finalized-20261220.json");
  const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org",
    process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
  const server = createReviewServer({ decisions, evidence, urls });
  server.listen(0, "127.0.0.1", () => {
    console.log("Operator review only: http://127.0.0.1:" + server.address().port + "/");
    console.log("Keep this process open. No signature or broadcast is performed by the server.");
  });
}
