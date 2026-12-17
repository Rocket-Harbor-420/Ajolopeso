#!/usr/bin/env node
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sdkFiles = [
  "sdk/evm-testnets.js",
  "sdk/evm-payment-networks.js",
  "sdk/merchant-verifier.js",
  "sdk/read-only-rpc.js",
  "sdk/offline-intent-verifier.js",
  "sdk/payment-intent.js",
  "sdk/payment-authorization.js",
  "sdk/arc-usdc-inspector.js",
];

async function filesUnder(directory) {
  const files = [];
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesUnder(relative));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

const serverFiles = (await filesUnder("server")).filter((file) =>
  (file.endsWith(".js") && !file.endsWith(".test.js")) || file.endsWith(".json"));
const schemaFiles = (await filesUnder("schema")).filter((file) => file.endsWith(".sql"));
const included = new Set([...serverFiles, ...schemaFiles, ...sdkFiles]);
const missing = [];

for (const file of [...serverFiles.filter((entry) => entry.endsWith(".js")), ...sdkFiles]) {
  const source = await readFile(path.join(root, file), "utf8");
  const imports = source.matchAll(/(?:import|export)\s+(?:[^'";]*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/g);
  for (const match of imports) {
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
    if (!included.has(resolved)) missing.push({ importer: file, import: match[1], resolved });
  }
}

const dockerfile = await readFile(path.join(root, "Dockerfile.api"), "utf8");
const dockerignore = (await readFile(path.join(root, ".dockerignore"), "utf8")).split(/\r?\n/).map((line) => line.trim());
for (const instruction of ["COPY --chown=node:node server ./server", "COPY --chown=node:node schema ./schema"]) {
  if (!dockerfile.includes(instruction)) missing.push({ importer: "Dockerfile.api", import: instruction, resolved: "source tree not copied" });
}
for (const rule of ["sdk", "!sdk", "sdk/*", ...sdkFiles.map((file) => `!${file}`)]) {
  if (!dockerignore.includes(rule)) missing.push({ importer: ".dockerignore", import: rule, resolved: "runtime SDK path may be excluded from build context" });
}
for (const file of sdkFiles) {
  if (!dockerfile.includes(file)) missing.push({ importer: "Dockerfile.api", import: file, resolved: "not copied" });
}
const browserFiles = ["sdk/vendor/qrcode-generator.mjs",
  ...["index.html", "style.css", "dashboard-config.js", "dashboard.js"].map(name => `products/merchant-toolkit/dashboard/${name}`),
  ...["index.html", "style.css", "checkout-config.js", "checkout.js", "checkout-helpers.js", "checkout-i18n.js"].map(name => `products/merchant-toolkit/checkout/${name}`)];
for (const file of browserFiles) {
  if (!dockerfile.includes(file) || !dockerignore.includes(`!${file}`)) {
    missing.push({ importer: "Dockerfile.api/.dockerignore", import: file, resolved: "public browser asset not included" });
  }
  await readFile(path.join(root, file));
}

if (missing.length) {
  process.stderr.write(JSON.stringify({ ok: false, missing }, null, 2) + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write(JSON.stringify({ ok: true, serverFiles: serverFiles.length, schemaFiles: schemaFiles.length, runtimeSdkFiles: sdkFiles.length }) + "\n");
}
