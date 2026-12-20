import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { verifyBaseUsdcTransfer } from "./verify-base-pilot-settlement.mjs";

// The invoice is supplied by the merchant after agreement. This tool only reads
// the chain. It cannot attest to consent, external origin, or accounting status.
export async function verifyCommercialReceipt(claim, urls, fetchImpl = fetch) {
  if (!claim || typeof claim.invoiceId !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(claim.invoiceId) ||
      claim.chainId !== 8453 || claim.currency !== "USDC" || claim.paymentMethod !== "direct") {
    throw Error("invalid_commercial_claim");
  }
  const proof = await verifyBaseUsdcTransfer(claim, claim.expectedPayer, urls, fetchImpl);
  return { ...proof, invoiceId: claim.invoiceId, classification: "PENDING_ATTRIBUTION",
    requiredReview: ["agreed invoice and payer consent", "external source and beneficial control",
      "duplicate transaction and invoice claims", "fees, restrictions and accounting treatment"] };
}

async function readStdin() {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk.toString("utf8");
    if (input.length > 65536) throw Error("input_too_large");
  }
  return input;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const source = process.argv[2] === "--stdin" ? await readStdin() : await readFile(process.argv[2], "utf8");
    const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org",
      process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
    console.log(JSON.stringify(await verifyCommercialReceipt(JSON.parse(source.replace(/^\uFEFF/, "")), urls), null, 2));
  } catch (error) {
    console.error(String(error.message));
    process.exitCode = 1;
  }
}
