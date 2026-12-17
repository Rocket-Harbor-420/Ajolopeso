import test from "node:test";
import assert from "node:assert/strict";
import { compareAllocation } from "./compare-ajop-allocation.mjs";

const units = n => (n * 10n ** 18n).toString();

test("historical allocations plus liquidity exceed fixed supply", () => {
  const result = compareAllocation();
  assert.equal(result.fitsSupply, false);
  assert.equal(result.deficitAtomic, units(5_250_000_000_000n));
  assert.equal(result.launchApproved, false);
});

test("a 40 percent sale fits the illustrated allocations exactly", () => {
  const result = compareAllocation({ sale: 4000 });
  assert.equal(result.fitsSupply, true);
  assert.equal(result.remainderAtomic, "0");
  assert.equal(result.amountsAtomic.liquidity, units(4_200_000_000_000n));
});

test("rejects invalid percentages", () => {
  assert.throws(() => compareAllocation({ sale: -1 }));
  assert.throws(() => compareAllocation({ staking: 0.5 }));
});
