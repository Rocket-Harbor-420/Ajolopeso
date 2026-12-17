import test from "node:test";
import assert from "node:assert/strict";
import { AJOP_SUPPLY, quoteAjopScenario, quoteApplicableFee, parseUsdc } from "./quote-ajop-economic-terms.mjs";

test("gross payment splits into permanent treasury, liquidity and holder budget", () => {
  const q = quoteAjopScenario("100", 125);
  assert.equal(q.ajop, "10000");
  assert.equal(q.lockedTreasuryUsdc, "50");
  assert.equal(q.liquidityUsdc, "25");
  assert.equal(q.holderBudgetUsdc, "25");
  assert.equal(q.illustrativeApplicableFeeUsdc, "1.25");
  assert.equal(q.transactionSent, false);
});

test("exact split conserves gross and rejects amounts the candidate rejects", () => {
  for (const input of ["0.000004", "1", "19.123456"]) {
    const q = quoteAjopScenario(input);
    const parts = [q.lockedTreasuryUsdc, q.liquidityUsdc, q.holderBudgetUsdc].map(parseUsdc);
    assert.equal(parts.reduce((a,b) => a+b, 0n), parseUsdc(input));
    assert.equal(q.illustrativeApplicableFeeUsdc, null);
  }
  for (const input of ["0.000001", "0.000002", "0.000003", "19.123457"]) assert.throws(() => quoteAjopScenario(input));
});

test("applicable fee is based on gross with explicit atomic rounding", () => {
  assert.equal(quoteApplicableFee(parseUsdc("100"), 125), 1_250_000n);
  assert.equal(quoteApplicableFee(4n, 125), 0n);
  for (const rate of [-1, 10001, 1.5, NaN]) assert.throws(() => quoteApplicableFee(4n, rate));
});

test("supply bound and invalid amounts are enforced", () => {
  assert.equal(AJOP_SUPPLY, 42_000_000_000_000n * 10n ** 18n);
  assert.equal(quoteAjopScenario("420000000000").ajop, "42000000000000");
  for (const input of ["420000000000.000004", "-1", "0", "1.0000001", "1e6", "NaN"]) {
    assert.throws(() => quoteAjopScenario(input));
  }
});
