import { pathToFileURL } from "node:url";

const SUPPLY = 42_000_000_000_000n * 10n ** 18n;
const BPS = 10_000n;

// Compare proposed allocations without changing a contract or submitting a transaction.
export function compareAllocation({ sale = 5000, milestones = 3000, staking = 1000,
  developer = 500, second = 500 } = {}) {
  const percentages = { sale, milestones, staking, developer, second };
  for (const value of Object.values(percentages)) {
    if (!Number.isInteger(value) || value < 0 || value > 10000) throw Error("Invalid basis points.");
  }
  const amounts = Object.fromEntries(Object.entries(percentages).map(([key, bps]) =>
    [key, SUPPLY * BigInt(bps) / BPS]));
  if (amounts.sale % 4n !== 0n) throw Error("Sale allocation must be divisible by four.");
  amounts.liquidity = amounts.sale / 4n;
  const total = Object.values(amounts).reduce((a, b) => a + b, 0n);
  const remainder = SUPPLY - total;
  return {
    supply: SUPPLY.toString(),
    amountsAtomic: Object.fromEntries(Object.entries(amounts).map(([key, value]) => [key, value.toString()])),
    remainderAtomic: remainder.toString(),
    deficitAtomic: (remainder < 0n ? -remainder : 0n).toString(),
    fitsSupply: remainder >= 0n,
    launchApproved: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const sale = process.argv[2] === undefined ? 5000 : Number(process.argv[2]);
    console.log(JSON.stringify(compareAllocation({ sale }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
