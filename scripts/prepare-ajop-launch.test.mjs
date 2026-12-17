import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeFunctionData } from "viem";
import { prepareAjopLaunch } from "./prepare-ajop-launch.mjs";

const artifact = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
const addr = (digit) => "0x" + digit.repeat(40);
const input = () => ({
  operator: addr("1"), factoryAddress: addr("2"),
  launch: {
    supply: "1000000000000000000000", developer: addr("3"), developerShareBps: 500, developerCliffSeconds: "7776000",
    treasury: addr("4"), saleOwner: addr("1"), unsoldRecipient: addr("5"),
    saleStartsAt: "200", saleEndsAt: "1000",
    tierCaps: ["500000000000000000000"], ajopPerUsdc: ["50"],
    milestoneThresholds: ["100000000000000000000", "250000000000000000000", "400000000000000000000"],
    milestoneBeneficiaries: [addr("5"), addr("5"), addr("5")],
    otherAllocations: [{ recipient: addr("6"), amount: "150000000000000000000" }],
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
  assert.equal(decoded.args[0].supply, 1000n * 10n ** 18n);
  assert.equal(decoded.args[0].developerCliffSeconds, 90n * 86400n);
  assert.ok(result.factoryDeployment.data.startsWith("0x" + artifact.contract.evm.bytecode.object));
});

test("rejects inconsistent allocations, stale dates and unexpected fields", () => {
  for (const change of [
    (v) => { v.launch.otherAllocations[0].amount = "1"; },
    (v) => { v.launch.saleStartsAt = "99"; },
    (v) => { v.launch.milestoneThresholds[1] = v.launch.milestoneThresholds[0]; },
    (v) => { v.privateKey = "must-not-be-used"; },
    (v) => { v.launch.otherAllocations[0].recipient = v.launch.developer; },
    (v) => { delete v.launch.developerCliffSeconds; },
    (v) => { v.launch.developerCliffSeconds = "31536000"; },
    (v) => { v.launch.developerCliffSeconds = "94608000"; },
  ]) {
    const value = input();
    change(value);
    assert.throws(() => prepareAjopLaunch(value, artifact, 100n));
  }
});

test("accepts an explicit zero cliff for linear vesting from launch", () => {
  const value = input();
  value.launch.developerCliffSeconds = "0";
  const result = prepareAjopLaunch(value, artifact, 100n);
  const decoded = decodeFunctionData({ abi: artifact.contract.abi, data: result.launchCall.data });
  assert.equal(decoded.args[0].developerCliffSeconds, 0n);
});
