import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { keccak256 } from "viem";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

const root = process.cwd();
const artifactPath = path.join(root, "out-solcjs", "BaseUsdcInvoiceRouter.json");
const buildPath = path.join(root, "out-solcjs", "BaseUsdcInvoiceRouter-build.json");
const sourcePath = path.join(root, "src", "payments", "BaseUsdcInvoiceRouter.sol");

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? null : process.argv[index + 1] ?? null;
}

function requireAddress(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{40}$/i.test(value) || /^0x0{40}$/i.test(value)) {
    throw new TypeError(`--${label} must be a non-zero EVM address.`);
  }
  return value.toLowerCase();
}

const treasury = requireAddress(argument("treasury"), "treasury");
const invoiceManager = requireAddress(argument("manager"), "manager");
const artifact = JSON.parse(await readFile(artifactPath, "utf8"));
const build = JSON.parse(await readFile(buildPath, "utf8"));
const source = await readFile(sourcePath);
const runtime = Buffer.from(artifact.evm.deployedBytecode.object, "hex");
const valuesByName = { treasury, invoiceManager };
const patchedNames = new Set();

for (const [id, references] of Object.entries(build.immutableReferences ?? {})) {
  const name = build.immutableNames?.[id];
  const value = valuesByName[name];
  if (!value) throw new Error(`Unrecognized or unapproved immutable reference ${id} (${name ?? "unknown"}).`);
  const encoded = Buffer.from(value.slice(2).padStart(64, "0"), "hex");
  for (const { start, length } of references) {
    if (length !== 32 || start < 0 || start + length > runtime.length) {
      throw new Error(`Unexpected immutable reference layout for ${name}.`);
    }
    encoded.copy(runtime, start);
  }
  patchedNames.add(name);
}

const expectedNames = new Set(Object.keys(valuesByName));
if (patchedNames.size !== expectedNames.size || [...expectedNames].some((name) => !patchedNames.has(name))) {
  throw new Error(`Compiled artifact immutables do not match the constructor: ${[...patchedNames].join(", ")}.`);
}

const runtimeCode = `0x${runtime.toString("hex")}`;
const creationCode = `0x${artifact.evm.bytecode.object}`;
console.log(JSON.stringify({
  contract: "BaseUsdcInvoiceRouter",
  network: "Base Mainnet",
  chainId: 8453,
  constructor: { treasury, invoiceManager },
  solcVersion: build.solcVersion,
  settings: {
    optimizer: build.settings?.optimizer,
    evmVersion: build.settings?.evmVersion,
  },
  sourceSha256: createHash("sha256").update(canonicalSourceBytes(source)).digest("hex"),
  creationBytecodeBytes: artifact.evm.bytecode.object.length / 2,
  creationCodeHash: keccak256(creationCode),
  runtimeBytecodeBytes: runtime.length,
  runtimeCodeHash: keccak256(runtimeCode),
}, null, 2));
