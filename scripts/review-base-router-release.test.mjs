import test from "node:test";
import assert from "node:assert/strict";
import { encodeDeployData, getContractAddress, keccak256 } from "viem";
import { validateReleasePolicy, reviewRelease } from "./review-base-router-release.mjs";

const policy = { chainId: 8453, deployer: "0x"+"11".repeat(20), treasury: "0x"+"22".repeat(20),
  invoiceManager: "0x"+"33".repeat(20), maxTotalFeeWei: "400" };
const artifact = { abi: [{ type: "constructor", stateMutability: "nonpayable", inputs: [
  { name: "treasury", type: "address" }, { name: "manager", type: "address" }] }], evm: { bytecode: { object: "6000" } } };
function draft(roles = policy) {
  const data = encodeDeployData({ abi: artifact.abi, bytecode: "0x6000", args: [roles.treasury, roles.invoiceManager] });
  return { authorization: false, broadcast: false, predictedAddress: getContractAddress({ from: roles.deployer, nonce: 9n }),
    quote: { ...roles, expiresAt: new Date(Date.now()+60000).toISOString(), blockNumber: "123", constructorDataKeccak: keccak256(data),
      gasLimitWithBuffer: "100", maxFeePerGasWei: "3", priorityFeePerGasWei: "1", l1FeeUpperBoundWei: "0", operatorFeeWei: "0",
      maxTotalFeeWei: "300", maxTotalFeeEth: "0.0000000000000003" },
    transaction: { type: "eip1559", chainId: 8453, from: roles.deployer, nonce: 9, value: "0x0", gas: "0x64",
      maxFeePerGas: "0x3", maxPriorityFeePerGas: "0x1", data } };
}
test("release review requires three explicit distinct roles and a sufficient fee ceiling", () => {
  assert.equal(validateReleasePolicy(policy, draft(), artifact), true);
  for (const changed of [{ treasury: null }, { treasury: policy.deployer }, { maxTotalFeeWei: "299" }, { chainId: 1 },
    { invoiceManager: "0x"+"44".repeat(20) }, { maxTotalFeeWei: null }]) {
    assert.throws(() => validateReleasePolicy({ ...policy, ...changed }, draft(), artifact));
  }
});

test("shared roles require an explicit boolean and still match the draft", () => {
  const shared = { ...policy, treasury: policy.deployer, invoiceManager: policy.deployer };
  assert.throws(() => validateReleasePolicy(shared, draft(shared), artifact));
  assert.throws(() => validateReleasePolicy({ ...shared, allowSharedRoles: "true" }, draft(shared), artifact));
  assert.equal(validateReleasePolicy({ ...shared, allowSharedRoles: true }, draft(shared), artifact), true);
  assert.throws(() => validateReleasePolicy({ ...shared, allowSharedRoles: true, treasury: policy.treasury }, draft(shared), artifact));
});
test("review rejects a source mismatch before contacting RPC", async () => {
  const d = draft(); d.sourceSha256 = "0".repeat(64);
  await assert.rejects(reviewRelease(policy, d, artifact, Buffer.from("different"), [], () => { throw Error("unexpected RPC"); }), /source hash/);
});
