import test from "node:test";
import assert from "node:assert/strict";
import { expectedCoordinatorRuntime, verifyCoordinatorDeployment } from "./verify-ajop-coordinator-deployment.mjs";

const operator = "0x" + "1".repeat(40), child = "0x" + "2".repeat(40);
const contract = { evm: { deployedBytecode: { object: "60" + "00".repeat(64),
  immutableReferences: { 10: [{ start: 1, length: 32 }], 20: [{ start: 33, length: 32 }] } } } };
const names = { 10: "operator", 20: "tokenDeployer" };

test("patches precisely the named immutable words", () => {
  const runtime = expectedCoordinatorRuntime(contract, names, { operator, tokenDeployer: child });
  assert.equal(runtime, "0x60" + operator.slice(2).padStart(64, "0") + child.slice(2).padStart(64, "0"));
});
test("rejects unknown, overlapping and missing immutable references", () => {
  assert.throws(() => expectedCoordinatorRuntime(contract, { 10: "operator", 20: "other" }, { operator, tokenDeployer: child }), /unknown_immutable/);
  const overlap = structuredClone(contract); overlap.evm.deployedBytecode.immutableReferences[20][0].start = 2;
  assert.throws(() => expectedCoordinatorRuntime(overlap, names, { operator, tokenDeployer: child }), /invalid_immutable_reference/);
  const missing = structuredClone(contract); delete missing.evm.deployedBytecode.immutableReferences[20];
  assert.throws(() => expectedCoordinatorRuntime(missing, names, { operator, tokenDeployer: child }), /missing_immutable/);
});
test("rejects incomplete transaction evidence before contacting providers", async () => {
  await assert.rejects(verifyCoordinatorDeployment({}, { operator, deployer: child, transactionHash: "0x1234" }, []), /invalid_transaction_hash/);
  await assert.rejects(verifyCoordinatorDeployment({}, { operator, deployer: child, transactionHash: "0x" + "a".repeat(64) },
    ["https://same.example", "https://same.example"]), /two_https_origins_required/);
});
