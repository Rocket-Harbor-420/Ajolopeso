import test from "node:test";
import assert from "node:assert/strict";
import { hasMinimumReserveCoverage, impactPercent, meetsDepthThreshold, spotOutput } from "../src/dex-logic.js";

const Q96 = 1n << 96n;

test("spot quote preserves 1:1 raw-unit price in both token directions", () => {
  assert.equal(spotOutput(25_000n, Q96, true), 25_000n);
  assert.equal(spotOutput(25_000n, Q96, false), 25_000n);
});

test("impact is measured against the spot output", () => {
  assert.equal(impactPercent(1_000n, 990n), 1);
  assert.equal(impactPercent(1_000n, 980n), 2);
  assert.equal(impactPercent(0n, 0n), null);
});

test("impact rounding is conservative at the one-percent launch limit", () => {
  assert.equal(impactPercent(1_000_000n, 990_000n), 1);
  assert.equal(impactPercent(1_000_000n, 989_999n), 1.0001);
  assert.equal(meetsDepthThreshold(impactPercent(1_000_000n, 989_999n)), false);
});

test("DEX depth gate requires a finite impact no greater than one percent", () => {
  assert.equal(meetsDepthThreshold(1), true);
  assert.equal(meetsDepthThreshold(0), true);
  assert.equal(meetsDepthThreshold(1.001), false);
  assert.equal(meetsDepthThreshold(null), false);
  assert.equal(meetsDepthThreshold(Number.NaN), false);
});

test("reserve safety gate requires at least 120 percent coverage", () => {
  assert.equal(hasMinimumReserveCoverage(12_000n), true);
  assert.equal(hasMinimumReserveCoverage(15_000n), true);
  assert.equal(hasMinimumReserveCoverage(11_999n), false);
  assert.equal(hasMinimumReserveCoverage(0n), false);
  assert.equal(hasMinimumReserveCoverage(12_000), false);
});
