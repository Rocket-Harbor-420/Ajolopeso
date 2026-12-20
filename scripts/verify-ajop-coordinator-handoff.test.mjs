import test from "node:test";
import assert from "node:assert/strict";
import { encodeDeployData, getContractAddress, keccak256 } from "viem";
import { verifyCoordinatorHandoff } from "./verify-ajop-coordinator-handoff.mjs";

const operator = "0x0000000000000000000000000000000000000001";
const deployer = "0x0000000000000000000000000000000000000002";
const artifact = { compiler: "fixture", contracts: { coordinator: {
  abi: [{ type: "constructor", inputs: [{ name: "operator_", type: "address" }] }],
  evm: { bytecode: { object: "6000" } },
} } };
const data = encodeDeployData({ abi: artifact.contracts.coordinator.abi, bytecode: "0x6000", args: [operator] });
const draft = { kind: "unsigned-progressive-coordinator-handoff", chainId: 8453, operator, deployer,
  predictedAddress: getContractAddress({ from: deployer, nonce: 3n }), dataKeccak256: keccak256(data),
  compiler: "fixture", expiresAt: "2026-12-20T12:00:00Z", signed: false, broadcast: false,
  readyForWalletReview: true, transaction: { type: "0x2", chainId: "0x2105", from: deployer,
    nonce: "0x3", value: "0x0", data, gas: "0x100", maxFeePerGas: "0x20", maxPriorityFeePerGas: "0x1" } };
const review = value => verifyCoordinatorHandoff(value, artifact, { operator, deployer }, Date.parse("2026-12-20T11:00:00Z"));

test("review binds the creation payload, sender, chain, nonce and fee limits", () => {
  const result = review(draft);
  assert.equal(result.executionFeeCeilingWei, "8192");
  assert.equal(result.dataKeccak256, keccak256(data));
  assert.equal(result.predictedAddress, draft.predictedAddress);
});

test("review rejects altered payloads, roles, limits and stale drafts", () => {
  for (const change of [{ data: "0x6001" }, { from: operator }, { chainId: "0x1" },
    { value: "0x1" }, { nonce: "0x4" }, { gas: "0x0" }, { maxPriorityFeePerGas: "0x21" },
    { to: operator }]) {
    assert.throws(() => review({ ...draft, transaction: { ...draft.transaction, ...change } }));
  }
  for (const change of [{ signed: true }, { broadcast: true }, { expiresAt: "2026-12-20T10:00:00Z" },
    { compiler: "different" }, { operator: deployer }]) assert.throws(() => review({ ...draft, ...change }));
});
