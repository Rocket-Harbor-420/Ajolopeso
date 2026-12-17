import { pathToFileURL } from "node:url";

export const AJOP_SUPPLY = 42_000_000_000_000n * 10n ** 18n;
export const AJOP_PER_USD = 100n;
const USDC_SCALE = 10n ** 6n;
const AJOP_SCALE = 10n ** 18n;

export function parseUsdc(value) {
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,6})?$/.test(value)) throw Error("Use a positive USDC amount with at most six decimals.");
  const [whole, fraction = ""] = value.split(".");
  const atomic = BigInt(whole) * USDC_SCALE + BigInt(fraction.padEnd(6, "0"));
  if (atomic <= 0n) throw Error("Amount must be positive.");
  return atomic;
}

function formatUnits(value, scale, decimals) {
  const fraction = (value % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return (value / scale).toString() + (fraction ? "." + fraction : "");
}

// Scenario only: assumes one USDC is one USD. No network, signing or transfers.
export function quoteAjopScenario(usdcAmount) {
  const gross = parseUsdc(usdcAmount);
  const ajop = gross * AJOP_PER_USD * AJOP_SCALE / USDC_SCALE;
  if (ajop > AJOP_SUPPLY) throw Error("Scenario exceeds total AJOP supply.");
  const treasury = gross / 2n, liquidity = gross / 4n, team = gross / 4n;
  const remainder = gross - treasury - liquidity - team;
  return {
    assumption: "1 USDC = 1 USD; no fees; allocations rounded down to atomic units",
    grossUsdc: formatUnits(gross, USDC_SCALE, 6),
    ajop: formatUnits(ajop, AJOP_SCALE, 18),
    lockedTreasuryUsdc: formatUnits(treasury, USDC_SCALE, 6),
    liquidityUsdc: formatUnits(liquidity, USDC_SCALE, 6),
    teamDecisionUsdc: formatUnits(team, USDC_SCALE, 6),
    unallocatedRoundingUsdc: formatUnits(remainder, USDC_SCALE, 6),
    transactionSent: false,
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { console.log(JSON.stringify(quoteAjopScenario(process.argv[2] ?? "1"), null, 2)); }
  catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
}