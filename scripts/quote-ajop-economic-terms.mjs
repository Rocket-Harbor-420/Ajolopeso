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

// An optional rate is an illustrative applicable fee, not a contract charge.
// Integer division rounds down to the smallest USDC unit.
export function quoteApplicableFee(gross, feeBps) {
  if (typeof gross !== "bigint" || gross <= 0n || !Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10000) {
    throw Error("Provide a positive gross amount and an applicable fee rate from 0 to 10000 bps.");
  }
  return gross * BigInt(feeBps) / 10000n;
}

// Read-only scenario matching the candidate's exact 50/25/25 split.
// USDC = USD is an assumption. No fee is charged or deducted by this candidate.
export function quoteAjopScenario(usdcAmount, applicableFeeBps = null) {
  const gross = parseUsdc(usdcAmount);
  if (gross % 4n !== 0n) throw Error("Gross USDC must be divisible by four atomic units for the candidate split.");
  const ajop = gross * AJOP_PER_USD * AJOP_SCALE / USDC_SCALE;
  if (ajop > AJOP_SUPPLY) throw Error("Scenario exceeds total AJOP supply.");
  const fee = applicableFeeBps === null ? null : quoteApplicableFee(gross, applicableFeeBps);
  return {
    assumption: "1 USDC = 1 USD; split on gross paid; no protocol fee configured",
    grossUsdc: formatUnits(gross, USDC_SCALE, 6),
    ajop: formatUnits(ajop, AJOP_SCALE, 18),
    lockedTreasuryUsdc: formatUnits(gross / 2n, USDC_SCALE, 6),
    liquidityUsdc: formatUnits(gross / 4n, USDC_SCALE, 6),
    holderBudgetUsdc: formatUnits(gross / 4n, USDC_SCALE, 6),
    illustrativeApplicableFeeUsdc: fee === null ? null : formatUnits(fee, USDC_SCALE, 6),
    feeNote: "Illustrative only; funding and collection of any applicable fee require a separate decision.",
    transactionSent: false
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const rate = process.argv[3] === undefined ? null : (/^\d+$/.test(process.argv[3]) ? Number(process.argv[3]) : NaN);
    console.log(JSON.stringify(quoteAjopScenario(process.argv[2] ?? "1", rate), null, 2));
  } catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
}
