import { pathToFileURL } from "node:url";

// Values are integer token units and USDC base units. No chain writes occur.
export function planLiquidity({ soldAjop, availableAjop = 0n }) {
  const maxSupply = 42000000000000n;
  const publicAllocation = maxSupply * 90n / 100n;
  const rate = 100n;
  if (typeof soldAjop !== "bigint" || typeof availableAjop !== "bigint" ||
      soldAjop < 0n || soldAjop > publicAllocation || soldAjop % rate !== 0n || availableAjop < 0n) {
    throw Error("Invalid sale quantity or inventory.");
  }
  const grossUsdc = soldAjop * 1000000n / rate;
  // The sale requires amounts divisible by four USDC atomic units.
  if (grossUsdc % 4n !== 0n) throw Error("Sale amount must split into four equal USDC parts.");
  const liquidityUsdc = grossUsdc / 4n;
  const requiredAjop = liquidityUsdc * rate / 1000000n;
  const shortfall = requiredAjop > availableAjop ? requiredAjop - availableAjop : 0n;
  return {
    maxSupplyAjop: maxSupply, publicAllocationAjop: publicAllocation, soldAjop, availableAjop,
    grossUsdcAtomic: grossUsdc, treasuryUsdcAtomic: grossUsdc / 2n,
    liquidityUsdcAtomic: liquidityUsdc, budgetUsdcAtomic: grossUsdc / 4n,
    requiredLiquidityAjop: requiredAjop, inventoryShortfallAjop: shortfall,
    // Inventory is not reserved by the sale. The operator must establish its source.
    inventoryCoversScenario: shortfall === 0n
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const soldAjop = process.argv[2] === undefined ? 37800000000000n : BigInt(process.argv[2]);
  const availableAjop = process.argv[3] === undefined ? 0n : BigInt(process.argv[3]);
  console.log(JSON.stringify(planLiquidity({ soldAjop, availableAjop }),
    (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
}
