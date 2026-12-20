import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, parseAbi } from "viem";
import { prepareCoordinatorLaunch } from "./prepare-ajop-coordinator-launch.mjs";

const coordinator = "0x1111111111111111111111111111111111111111";
const recipient = "0xE731C2f3dcd2BDd4A4aD3f48BC56bF52eB3D1c4A";
const config = {
  operatorRecipient: recipient, teamBeneficiary: "0x2222222222222222222222222222222222222222",
  lpRecipient: "0x3333333333333333333333333333333333333333",
  saleOwner: "0x4444444444444444444444444444444444444444",
  votingSeconds: 604800, executionDelaySeconds: 172800, quorumBps: 100
};
test("encodes the confirmed unlocked recipient in the coordinator launch call", () => {
  const call = prepareCoordinatorLaunch(coordinator, config);
  const abi = parseAbi(["function launch((address operatorRecipient,address teamBeneficiary,address lpRecipient,address saleOwner,uint64 votingSeconds,uint64 executionDelaySeconds,uint16 quorumBps) config)"]);
  const decoded = decodeFunctionData({ abi, data: call.data });
  assert.equal(decoded.functionName, "launch");
  assert.equal(decoded.args[0].operatorRecipient, recipient);
  assert.equal(decoded.args[0].votingSeconds, 604800n);
  assert.equal(call.signed, false);
  assert.equal(call.broadcast, false);
});
test("rejects missing roles, invalid governance, and self recipients", () => {
  for (const changes of [{ teamBeneficiary: null }, { lpRecipient: null }, { saleOwner: coordinator },
    { quorumBps: 0 }, { votingSeconds: 365 * 86400 }, { privateKey: "unexpected" }]) {
    assert.throws(() => prepareCoordinatorLaunch(coordinator, { ...config, ...changes }));
  }
});
