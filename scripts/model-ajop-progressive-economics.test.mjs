import test from "node:test";
import assert from "node:assert/strict";
import { modelAjop } from "./model-ajop-progressive-economics.mjs";

test("quantifies full distribution, proceeds and additional LP inventory", () => {
  const model = modelAjop({ maxSupplyAjop: "42000000000000", ajopPerUsdc: "100" });
  assert.equal(model.impliedFdvUsdc, "420000000000");
  assert.deepEqual(model.fullSale, { grossUsdc: "378000000000", treasuryUsdc: "189000000000",
    liquidityUsdc: "94500000000", budgetUsdc: "94500000000", liquidityInventoryAjop: "9450000000000",
    unallocatedInventoryShortfallAjop: "9450000000000" });
  assert.equal(model.example100Usdc.collateralFor100UsdcProposalAjop, "40000");
});
test("rejects invalid and inexact scenarios", () => {
  for (const input of [{ maxSupplyAjop: "0", ajopPerUsdc: "100" },
    { maxSupplyAjop: "21", ajopPerUsdc: "100" }]) assert.throws(() => modelAjop(input));
});
