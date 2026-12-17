import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = fileURLToPath(new URL("../docs/launch/base-usdc-coverage-20261217/", import.meta.url));
const read = async name => JSON.parse(await readFile(path.join(dir, name), "utf8"));
const check = (ok, message) => { if (!ok) throw Error(message); };
const summary = await read("coverage.json");
const docs = [];
for (const f of summary.files) {
  check(path.basename(f.name) === f.name, "Invalid file name");
  const bytes = await readFile(path.join(dir, f.name));
  check(createHash("sha256").update(bytes).digest("hex") === f.sha256, "Hash mismatch");
  const d = JSON.parse(bytes);
  check(d.chainId === summary.chainId && d.recipient.toLowerCase() === summary.recipient.toLowerCase(), "Scope mismatch");
  check(d.providers.length === 2 && d.providers[0].origin !== d.providers[1].origin, "Two providers required");
  check(d.providers.every(p => p.logs.length === 0), "Transfers require reconciliation");
  docs.push(d);
}
const primary = docs.slice(0, 2), retries = docs.slice(2);
check(retries.every(d => d.agreed && d.providers.every(p => p.complete && p.failedRanges.length === 0)), "Incomplete retry");
let expected = BigInt(summary.fromBlock), batches = 0;
for (const d of primary) {
  const end = BigInt(d.toBlock);
  check(BigInt(d.fromBlock) === expected, "Gap or overlap");
  for (let a = expected; a <= end; a += 100n) {
    const b = a + 99n < end ? a + 99n : end;
    const failed = d.providers.some(p => p.failedRanges.some(([x,y]) => BigInt(x) <= b && BigInt(y) >= a));
    if (failed) {
      const covering = retries.filter(r => r.providers.every((p,i) => p.origin === d.providers[i].origin) &&
        BigInt(r.fromBlock) <= a && BigInt(r.toBlock) >= b);
      check(covering.length === 1, "Missing or ambiguous retry");
    } else {
      check(d.providers.every(p => p.complete || p.failedRanges.length > 0), "Invalid provider state");
    }
    batches++;
  }
  expected = end + 1n;
}
check(expected === BigInt(summary.toBlock) + 1n && summary.twoProviderCoverageAfterRetries &&
  summary.incomingTransfersObserved === 0 && summary.externalRevenueRecognized === 0, "Invalid summary");
console.log(JSON.stringify({ verified: true, fromBlock: summary.fromBlock, toBlock: summary.toBlock, batches, transfers: 0 }));
