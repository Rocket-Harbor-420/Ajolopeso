import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest, canonicalSourceBytes } from "./production-source-manifest.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sdkRuntime = new Set(["sdk/evm-testnets.js", "sdk/evm-payment-networks.js", "sdk/merchant-verifier.js",
  "sdk/read-only-rpc.js", "sdk/offline-intent-verifier.js", "sdk/payment-intent.js", "sdk/payment-authorization.js", "sdk/merchant-checkout.js",
  "sdk/ajolopeso-pay.js", "sdk/offline-transport.js", "sdk/pending-intent-queue.js", "sdk/arc-usdc-inspector.js",
  "sdk/vendor/qrcode-generator.mjs", "sdk/vendor/QRCODE-GENERATOR-LICENSE.md", "sdk/cctp-fee-quote.js", "sdk/cctp-fee-quote.d.ts"]);
const toolkitRuntime = new Set([
  ...["index.html", "style.css", "checkout-config.js", "checkout.js", "checkout-helpers.js", "checkout-i18n.js"]
    .map(name => `products/merchant-toolkit/checkout/${name}`),
  ...["index.html", "style.css", "dashboard-config.js", "dashboard.js"]
    .map(name => `products/merchant-toolkit/dashboard/${name}`),
  "products/merchant-toolkit/cli/ajopeso.mjs", "products/merchant-toolkit/connectors/node-checkout.mjs",
  "products/merchant-toolkit/integrations/medusa/order-checkout.mjs",
  "products/merchant-toolkit/connectors/webhook-verifier.mjs", "products/merchant-toolkit/connectors/reference-webhook-consumer.mjs",
  "products/merchant-toolkit/connectors/reference-webhook-schema.sql",
]);
const fixed = new Set(["package.json", "package-lock.json", "Dockerfile.api", ".dockerignore",
  "scripts/preflight-base-production.mjs", "scripts/monitor-production.mjs", "scripts/inspect-arc-usdc-receipt.mjs", "scripts/quote-cctp-usdc-fees.mjs"]);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const runtimeFile = file => fixed.has(file) || sdkRuntime.has(file) || toolkitRuntime.has(file) ||
  /^sdk\/[^/]+\.d\.ts$/.test(file) || /^products\/merchant-toolkit\/connectors\/[^/]+\.d\.mts$/.test(file) ||
  (/^server\/.+\.(?:js|json)$/.test(file) && !/\.test\.js$/.test(file)) ||
  /^schema\/.+\.sql$/.test(file) ||
  /^deploy\/(?:compose\.production\.yml|README\.production\.md|backup-postgres\.sh|restore-postgres\.sh)$/.test(file);

export async function verifyRelease(directory) {
  const base = await realpath(directory);
  const manifest = JSON.parse(await readFile(path.join(base, "release-manifest.json"), "utf8"));
  if (manifest.format !== "ajolopeso-runtime-release-v1" || !Array.isArray(manifest.files) ||
      !/^[a-f0-9]{64}$/.test(manifest.sourceTreeSha256 ?? "")) throw new Error("Invalid release manifest");
  // Anchor the release to the separately recorded source candidate, not just its own hashes.
  const source = JSON.parse(await readFile(path.join(root, "docs/launch/production-source-candidate-2026-12-17.json"), "utf8"));
  if (!Array.isArray(source.files) || hash(JSON.stringify(source.files)) !== source.treeSha256 ||
      manifest.sourceTreeSha256 !== source.treeSha256 ||
      JSON.stringify(manifest.files) !== JSON.stringify(source.files.filter(entry => runtimeFile(entry.path)))) {
    throw new Error("Release manifest differs from the recorded source candidate");
  }
  const seen = new Set();
  for (const entry of manifest.files) {
    if (typeof entry.path !== "string" || entry.path.includes("\\") || !runtimeFile(entry.path) ||
        entry.path.split("/").some(part => !part || part === "." || part === "..") || seen.has(entry.path)) {
      throw new Error("Invalid release path");
    }
    seen.add(entry.path);
    const target = await realpath(path.join(base, entry.path));
    const relative = path.relative(base, target);
    if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) throw new Error("Release path escapes directory");
    if (hash(await readFile(target)) !== entry.sha256) throw new Error(`Release hash mismatch: ${entry.path}`);
  }
  for (const file of [...fixed, ...sdkRuntime, ...toolkitRuntime, "server/main.js", "server/merchant-api.js", "server/migrate.js", "deploy/compose.production.yml"]) {
    if (!seen.has(file)) throw new Error(`Missing release file: ${file}`);
  }
  // Check local browser asset references against the packaged allowlist.
  const browserFiles = [...toolkitRuntime].filter(file => /\/(checkout|dashboard)\/[^/]+\.(html|js)$/.test(file));
  for (const file of browserFiles) {
    const sourceText = await readFile(path.join(base, file), "utf8");
    const references = file.endsWith(".html")
      ? [...sourceText.matchAll(/(?:src|href)=["'](\.[^"']+)["']/g)].map(match => match[1])
      : [...sourceText.matchAll(/\bfrom\s+["'](\.[^"']+)["']/g)].map(match => match[1]);
    for (const reference of references) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), reference));
      if (!seen.has(target)) throw new Error(`Missing browser asset: ${file} -> ${target}`);
    }
  }
  async function checkExtras(relative = "") {
    for (const entry of await readdir(path.join(base, relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (!relative && (name === "node_modules" || name === "release-manifest.json")) continue;
      if (entry.isSymbolicLink()) throw new Error(`Unexpected release symlink: ${name}`);
      if (entry.isDirectory()) await checkExtras(name);
      else if (!seen.has(name)) throw new Error(`Unexpected release file: ${name}`);
    }
  }
  await checkExtras();
  return { files: seen.size, sourceTreeSha256: manifest.sourceTreeSha256, deploymentApproval: false };
}

export async function stageRelease() {
  const recorded = JSON.parse(await readFile(path.join(root, "docs/launch/production-source-candidate-2026-12-17.json"), "utf8"));
  const current = await buildManifest();
  if (JSON.stringify(current) !== JSON.stringify(recorded)) throw new Error("Source candidate changed; review and record it first");
  const output = path.join(root, ".tmp", `production-release-${current.treeSha256.slice(0, 12)}`);
  await mkdir(path.dirname(output), { recursive: true });
  try { await mkdir(output); } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const result = await verifyRelease(output);
    if (result.sourceTreeSha256 !== current.treeSha256) throw new Error("Existing release has a different source index");
    return { directory: output, ...result, reused: true };
  }
  const files = current.files.filter(entry => runtimeFile(entry.path));
  for (const entry of files) {
    const target = path.join(output, entry.path);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, canonicalSourceBytes(await readFile(path.join(root, entry.path))));
  }
  await writeFile(path.join(output, "release-manifest.json"), JSON.stringify({
    format: "ajolopeso-runtime-release-v1", sourceTreeSha256: current.treeSha256, files,
  }, null, 2) + "\n");
  return { directory: output, ...await verifyRelease(output), reused: false };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode === "--stage") console.log(JSON.stringify(await stageRelease(), null, 2));
  else if (mode === "--verify" && process.argv[3]) console.log(JSON.stringify(await verifyRelease(process.argv[3]), null, 2));
  else throw new Error("Use --stage or --verify <directory>.");
}
