import test from "node:test";
import assert from "node:assert/strict";
import { planLiquidity } from "./plan-ajop-liquidity-inventory.mjs";

test("full public distribution needs another 22.5 percent of maximum for liquidity", () => {
  const p = planLiquidity({ soldAjop: 37800000000000n });
  assert.equal(p.grossUsdcAtomic, 378000000000n * 1000000n);
  assert.equal(p.treasuryUsdcAtomic + p.liquidityUsdcAtomic + p.budgetUsdcAtomic, p.grossUsdcAtomic);
  assert.equal(p.requiredLiquidityAjop, 9450000000000n);
  assert.equal(p.requiredLiquidityAjop * 1000n / p.maxSupplyAjop, 225n);
  assert.equal(p.inventoryCoversScenario, false);
});
test("a voluntary five percent allocation covers only a fraction of the sale", () => {
  const p = planLiquidity({ soldAjop: 8400000000000n, availableAjop: 2100000000000n });
  assert.equal(p.requiredLiquidityAjop, 2100000000000n);
  assert.equal(p.inventoryShortfallAjop, 0n);
  assert.equal(p.inventoryCoversScenario, true);
  const full = planLiquidity({ soldAjop: 37800000000000n, availableAjop: 2100000000000n });
  assert.equal(full.inventoryShortfallAjop, 7350000000000n);
});
test("rejects negative, excess and unsupported fractional scenarios", () => {
  for (const input of [{ soldAjop: -1n }, { soldAjop: 37800000000100n },
    { soldAjop: 1n }, { soldAjop: 100n, availableAjop: -1n }]) {
    assert.throws(() => planLiquidity(input));
  }
});
