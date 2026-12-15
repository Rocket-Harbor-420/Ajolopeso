import test from "node:test";
import assert from "node:assert/strict";
import { amountToAtomic, amountToDisplay, startOfNextUtcDay, startOfUtcDay } from "./format.js";

test("decimal checkout amounts convert exactly without floating point", () => {
  assert.equal(amountToAtomic("12.34", 6), "12340000");
  assert.equal(amountToAtomic("0.000001", 6), "1");
  assert.equal(amountToAtomic("1.000000000000000001", 18), "1000000000000000001");
});

test("decimal amounts reject invalid, zero, negative, scientific, and over-precision input", () => {
  for (const value of ["0", "-1", "1e2", "1.0000001", ".5", "1."]) {
    assert.throws(() => amountToAtomic(value, 6));
  }
  assert.throws(() => amountToAtomic("1", -1));
  assert.throws(() => amountToAtomic("1", 256));
});

test("atomic amounts format without rounding", () => {
  assert.equal(amountToDisplay("2500000", 6), "2.5");
  assert.equal(amountToDisplay("1000000", 6), "1");
  assert.equal(amountToDisplay("1000000000000000001", 18), "1.000000000000000001");
  assert.equal(amountToDisplay("42", 0), "42");
});

test("dashboard date filters use inclusive UTC start and exclusive next-day end", () => {
  assert.equal(startOfUtcDay("2028-02-28"), "2028-02-28T00:00:00.000Z");
  assert.equal(startOfNextUtcDay("2028-02-28"), "2028-02-29T00:00:00.000Z");
  assert.equal(startOfUtcDay(""), "");
  assert.equal(startOfNextUtcDay(""), "");
  assert.throws(() => startOfNextUtcDay("invalid"));
});
