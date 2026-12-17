// SPDX-License-Identifier: UNLICENSED
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodeAbiParameters } from "viem";
import { prepareComponents } from "./prepare-ajop-components.mjs";

const artifacts = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchComponents.json", "utf8"));
const addr = n => "0x" + n.repeat(40);
const config = () => ({ factory: addr("1"), lpRecipient: addr("2"), votingDelayBlocks: "10",
  votingPeriodBlocks: "100", executionDelayBlocks: "20", quorumBps: "500" });

test("component deployment data contains explicit governance and LP controls", () => {
  const result = prepareComponents(config(), artifacts);
  assert.equal(result.chainId, 8453);
  assert.equal(result.broadcast, false);
  assert.equal(result.signed, false);
  const decode = (name, data) => {
    const artifact = artifacts[name];
    const constructor = artifact.abi.find(item => item.type === "constructor");
    const prefix = "0x" + artifact.evm.bytecode.object;
    assert.ok(data.startsWith(prefix));
    return decodeAbiParameters(constructor.inputs, "0x" + data.slice(prefix.length));
  };
  assert.deepEqual(decode("liquidity", result.liquidity.data).map(s => s.toLowerCase()), [addr("1"), addr("2")]);
  assert.deepEqual(decode("budget", result.budget.data).slice(1).map(String), ["10", "100", "20", "500"]);
});

test("missing recipients and invalid voting parameters are rejected", () => {
  for (const patch of [{ lpRecipient: "0x" }, { quorumBps: "10001" }, { votingDelayBlocks: "0" },
    { votingPeriodBlocks: "-1" }, { executionDelayBlocks: undefined }]) {
    assert.throws(() => prepareComponents({ ...config(), ...patch }, artifacts));
  }
});