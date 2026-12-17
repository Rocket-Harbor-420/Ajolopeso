import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";
import { verifyRouterArtifact } from "./prepare-base-router-handoff.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const files = ["src/payments/BaseUsdcInvoiceRouter.sol", "package.json", "package-lock.json",
  ...["production-source-manifest.mjs", "compile-base-usdc-invoice-router.mjs", "estimate-base-usdc-invoice-router-deploy.mjs",
    "prepare-base-router-handoff.mjs", "verify-base-router-draft.mjs", "verify-base-router-deployment.mjs",
    "review-base-router-release.mjs", "base-router-release-policy.example.json", "stage-base-router-contract.mjs"].map(f => `scripts/${f}`),
  "out-solcjs/BaseUsdcInvoiceRouter.json", "out-solcjs/BaseUsdcInvoiceRouter-build.json"];

async function contents() {
  const source = await readFile(path.join(root, files[0]));
  const artifact = JSON.parse(await readFile(path.join(root, "out-solcjs/BaseUsdcInvoiceRouter.json"), "utf8"));
  const compiler = verifyRouterArtifact(source, artifact);
  const build = JSON.parse(await readFile(path.join(root, "out-solcjs/BaseUsdcInvoiceRouter-build.json"), "utf8"));
  const immutableIds = Object.keys(artifact.evm.deployedBytecode.immutableReferences ?? {});
  if (build.solcVersion !== compiler || JSON.stringify(build.immutableReferences) !==
      JSON.stringify(artifact.evm.deployedBytecode.immutableReferences) || immutableIds.length !== 1 ||
      build.immutableNames?.[immutableIds[0]] !== "treasury" || build.settings?.evmVersion !== "cancun" ||
      build.settings?.optimizer?.enabled !== true || build.settings?.optimizer?.runs !== 200) {
    throw Error("Contract build metadata differs from verified artifact.");
  }
  const entries = await Promise.all(files.map(async file => ({ path: file,
    bytes: canonicalSourceBytes(await readFile(path.join(root, file))) })));
  const manifest = { format: "ajolopeso-base-router-contract-v1", chainId: 8453, compiler,
    deploymentApproval: false, roles: "unassigned", files: entries.map(e => ({ path: e.path, sha256: hash(e.bytes) })) };
  return { entries, manifest };
}

export async function verifyContractBundle(directory) {
  const { entries, manifest } = await contents();
  const saved = JSON.parse(await readFile(path.join(directory, "contract-manifest.json"), "utf8"));
  if (JSON.stringify(saved) !== JSON.stringify(manifest)) throw Error("Contract manifest differs from current verified source.");
  for (const entry of entries) {
    if (hash(await readFile(path.join(directory, entry.path))) !== hash(entry.bytes)) throw Error(`Contract bundle mismatch: ${entry.path}`);
  }
  async function checkExtra(dir = "") {
    for (const item of await readdir(path.join(directory, dir), { withFileTypes: true })) {
      const name = dir ? `${dir}/${item.name}` : item.name;
      if (item.isSymbolicLink()) throw Error("Unexpected bundle symlink.");
      if (item.isDirectory()) await checkExtra(name);
      else if (name !== "contract-manifest.json" && !files.includes(name)) throw Error(`Unexpected bundle file: ${name}`);
    }
  }
  await checkExtra();
  return { verified: true, chainId: 8453, files: entries.length, deploymentApproval: false };
}

export async function stageContractBundle() {
  const { entries, manifest } = await contents();
  const id = hash(Buffer.from(JSON.stringify(manifest))).slice(0, 16);
  const directory = path.join(root, ".tmp", `base-router-contract-${id}`);
  await mkdir(path.dirname(directory), { recursive: true });
  try { await mkdir(directory); } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return { directory, ...await verifyContractBundle(directory), reused: true };
  }
  for (const entry of entries) {
    const target = path.join(directory, entry.path);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, entry.bytes, { flag: "wx" });
  }
  await writeFile(path.join(directory, "contract-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  return { directory, ...await verifyContractBundle(directory), reused: false };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, directory] = process.argv.slice(2);
  if (mode === "--stage") console.log(JSON.stringify(await stageContractBundle(), null, 2));
  else if (mode === "--verify" && directory) console.log(JSON.stringify(await verifyContractBundle(directory), null, 2));
  else throw Error("Use --stage or --verify <directory>.");
}
