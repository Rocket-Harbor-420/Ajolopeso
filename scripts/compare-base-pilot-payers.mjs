import { pathToFileURL } from "node:url";
import { preflightPilot, RECIPIENT } from "./preflight-base-usdc-pilot.mjs";

// Public-address, read-only checks. A ready result is never authorization to pay.
export async function comparePilotPayers(payers, urls, preflight = preflightPilot) {
  if (!Array.isArray(payers) || payers.length < 1 || payers.length > 5 ||
      payers.some(p => typeof p !== "string" || !/^0x[0-9a-f]{40}$/i.test(p) ||
        /^0x0{40}$/i.test(p) || p.toLowerCase() === RECIPIENT.toLowerCase()) ||
      new Set(payers.map(p => p.toLowerCase())).size !== payers.length) {
    throw Error("Provide 1 to 5 distinct nonzero public payer addresses, excluding the recipient.");
  }
  const results = [];
  for (const payer of payers) {
    try {
      const check = await preflight(payer, urls);
      const reasons = [];
      if (!check.agreement) reasons.push("rpc_disagreement");
      if (BigInt(check.usdcAtomic) < 10000n) reasons.push("insufficient_usdc");
      if (BigInt(check.ethWei) === 0n) reasons.push("no_native_gas");
      if (!check.simulations.every(Boolean)) reasons.push("simulation_failed");
      if (!check.readyForWalletReview && !reasons.length) reasons.push("fee_or_nonce_check_failed");
      results.push({ payer, status: check.readyForWalletReview ? "ready_for_wallet_review" : "not_ready",
        reasons, finalizedBlock: check.finalizedBlock, usdcAtomic: check.usdcAtomic, ethWei: check.ethWei });
    } catch {
      results.push({ payer, status: "unverified", reasons: ["preflight_unavailable"] });
    }
  }
  return { observedAt: new Date().toISOString(), chainId: 8453, recipient: RECIPIENT,
    amountAtomic: "10000", results, signed: false, broadcast: false,
    note: "Public balances and simulations only. Confirm payer authority, fees and consent in the wallet before any payment." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org",
    process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
  try { console.log(JSON.stringify(await comparePilotPayers(process.argv.slice(2), urls), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}