import test from "node:test";
import assert from "node:assert/strict";
import { prepareCoordinatorLaunch } from "../../scripts/prepare-ajop-coordinator-launch.mjs";
import { verifyLaunchQuote } from "./verify-ajop-launch-quote.mjs";

const addr = digit => "0x" + digit.repeat(40);
const coordinator = addr("1");
const decisions = {
  coordinatorOperator: addr("2"),
  launchConfig: { operatorRecipient: addr("3"), teamBeneficiary: addr("3"), lpRecipient: addr("4"),
    saleOwner: addr("2"), votingSeconds: 604800, executionDelaySeconds: 172800, quorumBps: 100 }
};
const observed = Date.parse("2026-12-21T01:20:00Z");
function fixture() {
  const call = prepareCoordinatorLaunch(coordinator, decisions.launchConfig);
  return { kind: "read-only-coordinator-launch-preflight", chainId: 8453, coordinator,
    operator: decisions.coordinatorOperator, observedAt: new Date(observed).toISOString(),
    expiresAt: new Date(observed + 300000).toISOString(), dataKeccak256: call.dataKeccak256,
    nonce: "10", estimatedTotalWei: "250", balanceWei: "1000", fundingShortfallWei: "0",
    signed: false, broadcast: false,
    unsignedTransaction: { type: "0x2", chainId: "0x2105", from: decisions.coordinatorOperator,
      to: coordinator, value: "0x0", nonce: "0xa", gas: "0x64", maxFeePerGas: "0x2",
      maxPriorityFeePerGas: "0x1", data: call.data } };
}
test("accepts a fresh matching unsigned quote without authorizing spending", () => {
  const result = verifyLaunchQuote(fixture(), decisions, coordinator, observed + 1);
  assert.equal(result.spendingAuthorized, false);
  assert.equal(result.nonce, "10");
});
test("rejects changed payload, chain, fee, nonce, sender, extra fields and signatures", () => {
  for (const change of [
    q => q.unsignedTransaction.data += "00",
    q => q.unsignedTransaction.chainId = "0x1",
    q => q.unsignedTransaction.from = addr("5"),
    q => q.unsignedTransaction.to = addr("5"),
    q => q.unsignedTransaction.value = "0x1",
    q => q.unsignedTransaction.maxPriorityFeePerGas = "0x3",
    q => q.unsignedTransaction.nonce = "0xb",
    q => q.unsignedTransaction.accessList = [],
    q => q.estimatedTotalWei = "1",
    q => q.signed = true,
    q => q.broadcast = true
  ]) {
    const quote = fixture();
    change(quote);
    assert.throws(() => verifyLaunchQuote(quote, decisions, coordinator, observed + 1));
  }
});
test("rejects expired, future and extended validity windows", () => {
  assert.throws(() => verifyLaunchQuote(fixture(), decisions, coordinator, observed + 300000));
  assert.throws(() => verifyLaunchQuote(fixture(), decisions, coordinator, observed - 1));
  const quote = fixture();
  quote.expiresAt = new Date(observed + 300001).toISOString();
  assert.throws(() => verifyLaunchQuote(quote, decisions, coordinator, observed + 1));
});
test("rejects inconsistent shortfall and changed approved configuration", () => {
  const quote = fixture();
  quote.fundingShortfallWei = "1";
  assert.throws(() => verifyLaunchQuote(quote, decisions, coordinator, observed + 1));
  const changed = structuredClone(decisions);
  changed.launchConfig.quorumBps = 200;
  assert.throws(() => verifyLaunchQuote(fixture(), changed, coordinator, observed + 1));
});
