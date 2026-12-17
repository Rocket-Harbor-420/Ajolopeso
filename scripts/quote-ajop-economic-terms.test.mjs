import test from "node:test";
import assert from "node:assert/strict";
import { AJOP_SUPPLY, quoteAjopScenario, parseUsdc } from "./quote-ajop-economic-terms.mjs";

test("one USDC scenario follows the operator rate and gross allocations", () => {
  const q = quoteAjopScenario("1");
  assert.equal(q.ajop, "100");
  assert.equal(q.lockedTreasuryUsdc, "0.5");
  assert.equal(q.liquidityUsdc, "0.25");
  assert.equal(q.teamDecisionUsdc, "0.25");
  assert.equal(q.unallocatedRoundingUsdc, "0");
  assert.equal(q.transactionSent, false);
});

test("atomic rounding is explicit and never creates USDC", () => {
  const q = quoteAjopScenario("0.000001");
  assert.equal(q.ajop, "0.0001");
  assert.equal(q.unallocatedRoundingUsdc, "0.000001");
  for (const input of ["0.000001", "0.000002", "0.000003", "0.000004", "19.123457"]) {
    const x = quoteAjopScenario(input);
    const parts = [x.lockedTreasuryUsdc, x.liquidityUsdc, x.teamDecisionUsdc, x.unallocatedRoundingUsdc]
      .map(s => s === "0" ? 0n : parseUsdc(s));
    assert.equal(parts.reduce((a,b) => a+b, 0n), parseUsdc(input));
  }
});

test("supply bound and invalid amounts are enforced", () => {
  assert.equal(AJOP_SUPPLY, 42_000_000_000_000n * 10n ** 18n);
  assert.equal(quoteAjopScenario("420000000000").ajop, "42000000000000");
  for (const input of ["420000000000.000001", "-1", "0", "1.0000001", "1e6", "NaN"]) {
    assert.throws(() => quoteAjopScenario(input));
  }
});