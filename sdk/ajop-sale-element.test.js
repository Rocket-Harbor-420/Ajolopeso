import test from "node:test";
import assert from "node:assert/strict";
import { parseSaleAmount, mountAjopSaleCheckout } from "./ajop-sale-element.js";

test("parses exact sale lots and stablecoin limits without floating point", () => {
  assert.equal(parseSaleAmount("0.0004", 18, 400_000_000_000_000n), 400_000_000_000_000n);
  assert.equal(parseSaleAmount("1.006710", 6), 1_006_710n);
  for (const value of ["0", "-1", "1e3", "01", "0.0001", "1.0000000000000000001"]) {
    assert.throws(() => parseSaleAmount(value, 18, 400_000_000_000_000n));
  }
  assert.throws(() => parseSaleAmount("1.0000001", 6));
  assert.throws(() => mountAjopSaleCheckout(null, { manifest: {} }));
});
