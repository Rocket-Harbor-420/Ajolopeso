const Q192 = 1n << 192n;
const MIN_RESERVE_COVERAGE_BPS = 12_000n;

export function spotOutput(amountIn, sqrtPriceX96, tokenInIsToken0) {
  const squared = sqrtPriceX96 * sqrtPriceX96;
  return tokenInIsToken0 ? amountIn * squared / Q192 : amountIn * Q192 / squared;
}

export function impactPercent(spot, quote) {
  if (spot <= 0n || quote < 0n) return null;
  const loss = spot > quote ? spot - quote : 0n;
  const scaledImpact = (loss * 1_000_000n + spot - 1n) / spot;
  return Number(scaledImpact) / 10_000;
}

export function meetsDepthThreshold(impact) {
  return typeof impact === "number" && Number.isFinite(impact) && impact >= 0 && impact <= 1;
}

export function hasMinimumReserveCoverage(coverageBps) {
  return typeof coverageBps === "bigint" && coverageBps >= MIN_RESERVE_COVERAGE_BPS;
}
