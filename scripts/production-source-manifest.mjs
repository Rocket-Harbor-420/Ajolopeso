import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const roots = ["src", "script", "test", "server", "sdk", "cloudflare", "products/merchant-toolkit", "deploy", "schema", "scripts"];
const topFiles = ["package.json", "package-lock.json", "foundry.toml", "Dockerfile.api", ".dockerignore", ".github/workflows/api-container-smoke.yml", ".github/workflows/postgres-recovery-drill.yml", ".github/workflows/base-router-release-review.yml", ".github/workflows/public-service-monitor.yml", ".github/workflows/merchant-webhook-dispatch.yml", ".github/workflows/base-candidate-monitor.yml"];
const extensions = new Set([".sol", ".js", ".mjs", ".ts", ".mts", ".json", ".jsonc", ".sql", ".html", ".css", ".yml", ".yaml", ".sh", ".ps1", ".py", ".md", ".toml"]);
const excluded = new Set(["node_modules", ".git", ".secrets", "secrets", ".tmp", ".wrangler", "tmp", "out", "dist", "cache", "coverage"]);
const digest = data => createHash("sha256").update(data).digest("hex");

// All files in the source scope are text. Git may check them out with CRLF on Windows.
// The release uses canonical LF bytes so its hashes remain identical across platforms.
export function canonicalSourceBytes(bytes) {
  const text = bytes.toString("utf8");
  if (!Buffer.from(text, "utf8").equals(bytes)) throw new Error("Source scope contains invalid UTF-8.");
  return Buffer.from(text.replace(/\r\n/g, "\n"), "utf8");
}

export function selectTrackedSourceFiles(files, tracked, rejectUntracked = false) {
  const untracked = files.filter(file => !tracked.has(file));
  if (rejectUntracked && untracked.length) throw Error(`Stage new source files before recording the manifest: ${untracked.slice(0, 20).join(", ")}`);
  return { files: files.filter(file => tracked.has(file)), untracked };
}

export async function buildManifest(base = root, { rejectUntracked = false, sourceRevision = "HEAD" } = {}) {
  const files = [];
  async function visit(relative) {
    const entries = await readdir(path.join(base, relative), { withFileTypes: true });
    for (const entry of entries) {
      if (excluded.has(entry.name.toLowerCase()) || entry.name.toLowerCase().startsWith(".env")) continue;
      const child = `${relative}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`Symlink in source scope: ${child}`);
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) files.push(child);
    }
  }
  for (const dir of roots) await visit(dir);
  files.push(...topFiles);
  // Verification uses the committed tree. Recording may include newly staged
  // files. Neither mode admits files merely present on a runner's filesystem.
  if (!existsSync(path.join(base, ".git"))) throw new Error("A Git checkout is required to verify source provenance.");
  {
    const args = sourceRevision === "index" ? ["ls-files", "--cached", "-z"] : ["ls-tree", "-r", "--name-only", "-z", sourceRevision];
    const tracked = new Set(execFileSync("git", args, { cwd: base, maxBuffer: 20 * 1024 * 1024 })
      .toString("utf8").split("\0").filter(Boolean));
    const selected = selectTrackedSourceFiles(files, tracked, rejectUntracked);
    const { untracked } = selected;
    if (untracked.length) process.stderr.write(`Ignoring ${untracked.length} untracked source files outside the release.\n`);
    files.splice(0, files.length, ...selected.files);
  }
  files.sort();
  const entries = [];
  for (const file of files) entries.push({ path: file, sha256: digest(canonicalSourceBytes(await readFile(path.join(base, file)))) });
  return { format: "ajolopeso-source-candidate-v1", scope: "local-source-only-not-deployment-approval",
    treeSha256: digest(JSON.stringify(entries)), files: entries };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  const output = path.join(root, "docs/launch/production-source-candidate-2026-12-17.json");
  const manifest = await buildManifest(root, { rejectUntracked: mode === "--write", sourceRevision: mode === "--write" ? "index" : "HEAD" });
  if (mode === "--write") {
    await writeFile(output, JSON.stringify(manifest, null, 2) + "\n");
  } else if (mode === "--check") {
    const saved = JSON.parse(await readFile(output, "utf8"));
    if (JSON.stringify(saved) !== JSON.stringify(manifest)) {
      const expected = new Map((saved.files ?? []).map(entry => [entry.path, entry.sha256]));
      const actual = new Map(manifest.files.map(entry => [entry.path, entry.sha256]));
      const differences = [...new Set([...expected.keys(), ...actual.keys()])]
        .filter(file => expected.get(file) !== actual.get(file))
        .map(file => ({ path: file, state: !expected.has(file) ? "extra" : !actual.has(file) ? "missing" : "changed" }));
      throw new Error(`Source candidate differs from recorded manifest: ${JSON.stringify(differences.slice(0, 20))}`);
    }
  } else throw new Error("Use --write or --check.");
  console.log(JSON.stringify({ files: manifest.files.length, treeSha256: manifest.treeSha256, deploymentApproval: false }));
}
