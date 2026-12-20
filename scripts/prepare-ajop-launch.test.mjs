import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeFunctionData } from "viem";
import { DEVELOPER_UNLOCK_AT, prepareAjopLaunch } from "./prepare-ajop-launch.mjs";

const artifact = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
const addr = (digit) => "0x" + digit.repeat(40);
const units = n => (n * 10n ** 18n).toString();
const input = () => ({
  operator: addr("1"), factoryAddress: addr("2"),
  launch: {
    supply: units(42_000_000_000_000n), developer: addr("3"), developerShareBps: 500, developerUnlockAt: "1798783200",
    liquidityManager: addr("7"), budgetVault: addr("8"), saleOwner: addr("1"), unsoldRecipient: addr("5"),
    stakingBudget: units(4_200_000_000_000n), stakingDuration: "31536000", stakingRefundRecipient: addr("5"),
    saleStartsAt: "200", saleEndsAt: "1000",
    tierCaps: [units(16_800_000_000_000n)], ajopPerUsdc: ["100"],
    milestoneThresholds: ["100000000000000000000", "250000000000000000000", "400000000000000000000"],
    milestoneBeneficiaries: [addr("5"), addr("5"), addr("5")],
    otherAllocations: [{ recipient: addr("6"), amount: units(2_100_000_000_000n) }],
  },
});

test("encodes an explicit launch without signing or broadcasting", () => {
  const result = prepareAjopLaunch(input(), artifact, 100n);
  assert.equal(result.chainId, 8453);
  assert.equal(result.signed, false);
  assert.equal(result.broadcast, false);
  assert.equal(result.launchCall.to, addr("2"));
  const decoded = decodeFunctionData({ abi: artifact.contract.abi, data: result.launchCall.data });
  assert.equal(decoded.functionName, "launch");
  assert.equal(decoded.args[0].supply, 42_000_000_000_000n * 10n ** 18n);
  assert.equal(decoded.args[0].developerUnlockAt, DEVELOPER_UNLOCK_AT);
  assert.ok(result.factoryDeployment.data.startsWith("0x" + artifact.contract.evm.bytecode.object));
});

test("rejects inconsistent allocations, stale dates and unexpected fields", () => {
  for (const change of [
    (v) => { v.launch.developerShareBps = 499; },
    (v) => { v.launch.stakingBudget = units(4_199_999_999_999n); },
    (v) => { v.launch.otherAllocations[0].amount = "1"; },
    (v) => { v.launch.budgetVault = v.launch.liquidityManager; },
    (v) => { v.launch.ajopPerUsdc = ["50"]; },
    (v) => { v.launch.tierCaps[0] = (BigInt(v.launch.tierCaps[0]) - 4n).toString(); },
    (v) => { v.launch.supply = units(1000n); },
    (v) => { v.launch.otherAllocations[0].recipient = v.launch.developer; },
    (v) => { v.launch.saleStartsAt = "99"; },
    (v) => { v.launch.milestoneThresholds[1] = v.launch.milestoneThresholds[0]; },
    (v) => { v.privateKey = "must-not-be-used"; },
    (v) => { v.launch.otherAllocations[0].recipient = v.launch.developer; },
    (v) => { delete v.launch.developerUnlockAt; },
    (v) => { v.launch.developerUnlockAt = "1798783199"; },
    (v) => { v.launch.developerUnlockAt = "1798783201"; },
    (v) => { delete v.launch.stakingBudget; },
    (v) => { v.launch.stakingBudget = units(4_200_000_000_001n); },
    (v) => { v.launch.stakingDuration = "0"; },
    (v) => { v.launch.stakingRefundRecipient = "0x" + "0".repeat(40); },
  ]) {
    const value = input();
    change(value);
    assert.throws(() => prepareAjopLaunch(value, artifact, 100n));
  }
});

test("rejects tier caps that cannot be settled in exact USDC split lots", () => {
  const value = input();
  const total = BigInt(value.launch.tierCaps[0]);
  value.launch.tierCaps = [(total / 2n + 1n).toString(), (total / 2n - 1n).toString()];
  value.launch.ajopPerUsdc = ["100", "100"];
  assert.throws(() => prepareAjopLaunch(value, artifact, 100n), /minimum sale lot/);
  value.launch.tierCaps = ["400000000000000", (total - 400000000000000n).toString()];
  assert.equal(prepareAjopLaunch(value, artifact, 100n).chainId, 8453);
});

test("rejects a duration in place of the approved unlock date", () => {
  const value = input();
  value.launch.developerUnlockAt = "7776000";
  assert.throws(() => prepareAjopLaunch(value, artifact, 100n));
});
