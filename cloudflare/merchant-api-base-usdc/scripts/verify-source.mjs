import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = await readFile(path.join(root, "SOURCE_SHA256SUMS.txt"), "utf8");
let count = 0;
for (const line of manifest.trim().split(/\r?\n/)) {
  const match = /^([a-f0-9]{64})  ([a-zA-Z0-9_./-]+)$/.exec(line);
  if (!match || match[2].split("/").includes("..")) throw Error("Invalid source manifest");
  const content = (await readFile(path.join(root, match[2]), "utf8")).replace(/\r\n/g, "\n");
  const actual = createHash("sha256").update(content).digest("hex");
  if (actual !== match[1]) throw Error("Source hash mismatch: " + match[2]);
  count++;
}
console.log(JSON.stringify({ verifiedFiles: count, deploymentApproval: false }));
