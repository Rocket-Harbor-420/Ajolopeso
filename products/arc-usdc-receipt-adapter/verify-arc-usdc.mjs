#!/usr/bin/env node
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, verifyPayment } from "../evm-receipt-verifier/verify-evm-payment.mjs";

// Arc's ERC-20 interface emits six-decimal Transfer events. Native USDC
// sends use a different system emitter and are deliberately outside this adapter.
export const ARC_USDC = "0x3600000000000000000000000000000000000000";
export const ARC_NETWORKS = Object.freeze({ testnet: 5042002, mainnet: 5042 });

export function parseArcArgs(argv) {
  const options = new Map();
  const allowed = new Set(["--network", "--rpc", "--tx", "--recipient", "--amount", "--confirmations"]);
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!allowed.has(key) || options.has(key)) throw new Error("Unknown or duplicate option: " + key);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error("Missing value for " + key);
    options.set(key, value);
  }
  const network = options.get("--network");
  if (!Object.hasOwn(ARC_NETWORKS, network)) throw new Error("--network must be testnet or mainnet.");
  for (const key of allowed) if (!options.has(key)) throw new Error("Missing " + key);
  return parseArgs([
    "--rpc", options.get("--rpc"), "--tx", options.get("--tx"),
    "--chain-id", String(ARC_NETWORKS[network]), "--recipient", options.get("--recipient"),
    "--amount", options.get("--amount"), "--confirmations", options.get("--confirmations"),
    "--asset", "token", "--token", ARC_USDC, "--decimals", "6"
  ]);
}

export async function verifyArcUsdc(argv, fetchImpl = fetch) {
  return verifyPayment(parseArcArgs(argv), fetchImpl);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.includes("--help")) {
      console.log("node verify-arc-usdc.mjs --network testnet|mainnet --rpc URL --tx HASH --recipient ADDRESS --amount DECIMAL --confirmations N");
    } else {
      const result = await verifyArcUsdc(process.argv.slice(2));
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.status === "verified" ? 0 : 2;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
