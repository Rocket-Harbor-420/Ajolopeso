import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Whole-token and whole-USDC scenario. No market prices or collateral are assumed.
export function modelAjop({ maxSupplyAjop, ajopPerUsdc }) {
  const positive = (value, label) => {
    if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) throw Error("Invalid " + label + ".");
    return BigInt(value);
  };
  const cap = positive(maxSupplyAjop, "maximum supply");
  const rate = positive(ajopPerUsdc, "rate");
  if (cap % 20n || cap % rate || (cap * 9n / 10n) % rate) throw Error("Scenario requires exact whole-unit amounts.");
  const initial = cap / 10n, sold = cap - initial, gross = sold / rate;
  if (gross % 4n) throw Error("USDC split is not exact.");
  const treasury = gross / 2n, liquidity = gross / 4n, budget = gross / 4n;
  const liquidityAjop = liquidity * rate;
  const asStrings = object => Object.fromEntries(Object.entries(object).map(([k,v]) => [k, v.toString()]));
  return { scope: "fixed-sale-price-scenario-not-market-valuation", units: { amounts: "whole AJOP or USDC as named" },
    inputs: asStrings({ maxSupplyAjop: cap, ajopPerUsdc: rate }),
    allocationAjop: asStrings({ unlocked: cap / 20n, teamLocked: cap / 20n, publicSale: sold, initial }),
    fullSale: asStrings({ grossUsdc: gross, treasuryUsdc: treasury, liquidityUsdc: liquidity,
      budgetUsdc: budget, liquidityInventoryAjop: liquidityAjop, unallocatedInventoryShortfallAjop: liquidityAjop }),
    impliedFdvUsdc: (cap / rate).toString(),
    example100Usdc: asStrings({ buyerAjop: 100n * rate, treasuryUsdc: 50n, liquidityUsdc: 25n, budgetUsdc: 25n,
      liquidityInventoryAjop: 25n * rate, collateralFor100UsdcProposalAjop: 400n * rate }),
    caveat: "Fixed sale rate is not a market price. All 90% public-sale tokens are assigned to buyers. Liquidity inventory must come from existing holders or a revised allocation." };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw Error("Provide the launch decision JSON.");
  const decision = JSON.parse(readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""));
  console.log(JSON.stringify(modelAjop(decision), null, 2));
}
