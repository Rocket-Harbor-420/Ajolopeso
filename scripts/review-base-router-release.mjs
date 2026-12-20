import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";
import { verifyRouterArtifact } from "./prepare-base-router-handoff.mjs";
import { validateDraft, verifyDraftOnProviders } from "./verify-base-router-draft.mjs";

// Public role addresses and the fee ceiling are explicit inputs, never inferred from a draft.
export function validateReleasePolicy(policy, draft, artifact, now = Date.now()) {
  const names = ["deployer", "treasury", "invoiceManager"];
  if (!policy || policy.chainId !== 8453 || Object.keys(policy).some(k => !["chainId", ...names, "maxTotalFeeWei", "allowSharedRoles"].includes(k)) ||
      names.some(k => typeof policy[k] !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(policy[k]) || /^0x0{40}$/i.test(policy[k])) ||
      (policy.allowSharedRoles !== undefined && typeof policy.allowSharedRoles !== "boolean") ||
      (new Set(names.map(k => policy[k].toLowerCase())).size !== names.length && policy.allowSharedRoles !== true) ||
      typeof policy.maxTotalFeeWei !== "string" || !/^[1-9][0-9]{0,29}$/.test(policy.maxTotalFeeWei)) {
    throw Error("Provide public role addresses and a positive fee ceiling. Shared roles require explicit opt-in.");
  }
  validateDraft(draft, artifact, now);
  if (names.some(k => draft.quote[k]?.toLowerCase() !== policy[k].toLowerCase()) ||
      BigInt(draft.quote.maxTotalFeeWei) > BigInt(policy.maxTotalFeeWei)) {
    throw Error("Draft roles or fee exceed the proposed release policy.");
  }
  return true;
}

export async function reviewRelease(policy, draft, artifact, source, urls, fetchImpl = fetch) {
  validateReleasePolicy(policy, draft, artifact);
  const sourceSha256 = createHash("sha256").update(canonicalSourceBytes(source)).digest("hex");
  if (draft.sourceSha256 !== sourceSha256) throw Error("Draft source hash differs from the reviewed source.");
  const compilerVersion = verifyRouterArtifact(source, artifact);
  const verification = await verifyDraftOnProviders(draft, artifact, urls, fetchImpl);
  return { kind: "operator-release-review", authorization: false, broadcast: false, chainId: 8453,
    sourceSha256, compilerVersion, roles: Object.fromEntries(["deployer", "treasury", "invoiceManager"].map(k => [k, policy[k]])),
    sharedRoles: new Set([policy.deployer, policy.treasury, policy.invoiceManager].map(v => v.toLowerCase())).size < 3,
    proposedFeeCeilingWei: policy.maxTotalFeeWei, estimatedMaxTotalFeeEth: verification.maxTotalFeeEth,
    predictedAddress: verification.predictedAddress, verifiedAt: verification.verifiedAt, expiresAt: verification.expiresAt,
    providers: verification.providers, remaining: ["operator approval and Ledger signature", "verify deployed bytecode and roles",
      "configure reconciliation and recovery", "authorized mainnet acceptance payment and receipt"] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [draftPath, policyPath] = process.argv.slice(2);
  const urls = [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL];
  if (!draftPath || !policyPath || urls.some(u => !u)) throw Error("Provide draft, public policy and two Base RPC environment variables.");
  const [draft, policy, artifact] = await Promise.all([draftPath, policyPath, "out-solcjs/BaseUsdcInvoiceRouter.json"]
    .map(async f => JSON.parse(await readFile(f, "utf8"))));
  const source = await readFile("src/payments/BaseUsdcInvoiceRouter.sol");
  console.log(JSON.stringify(await reviewRelease(policy, draft, artifact, source, urls), null, 2));
}
