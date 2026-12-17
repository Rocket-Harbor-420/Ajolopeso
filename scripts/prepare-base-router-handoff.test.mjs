import test from "node:test";
import assert from "node:assert/strict";
import { encodeDeployData, keccak256 } from "viem";
import { buildHandoff, verifyRouterArtifact } from "./prepare-base-router-handoff.mjs";
import { readFile } from "node:fs/promises";

const treasury = "0x1111111111111111111111111111111111111111";
const manager = "0x2222222222222222222222222222222222222222";
const artifact = { abi: [{ type: "constructor", inputs: [{ type: "address", name: "a" },
  { type: "address", name: "b" }], stateMutability: "nonpayable" }],
  evm: { bytecode: { object: "6000" } } };
const quote = { chainId: 8453, deployer: treasury, treasury, invoiceManager: manager,
  constructorDataKeccak: keccak256(encodeDeployData({ abi: artifact.abi, bytecode: "0x6000", args: [treasury, manager] })),
  gasLimitWithBuffer: "100", maxFeePerGasWei: "20", priorityFeePerGasWei: "1" };

test("draft binds creation data and never authorizes or broadcasts", () => {
  const draft = buildHandoff({ quote, artifact, nonce: 9, sourceSha256: "test", codeAtPredicted: "0x" });
  assert.equal(draft.authorization, false);
  assert.equal(draft.broadcast, false);
  assert.equal(draft.transaction.nonce, 9);
  assert.equal(draft.transaction.value, "0x0");
  assert.equal(keccak256(draft.transaction.data), quote.constructorDataKeccak);
});

test("draft rejects changed creation data, existing code and invalid nonce", () => {
  const args = { quote, artifact, nonce: 9, sourceSha256: "test", codeAtPredicted: "0x" };
  assert.throws(() => buildHandoff({ ...args, quote: { ...quote, constructorDataKeccak: "0x00" } }));
  assert.throws(() => buildHandoff({ ...args, codeAtPredicted: "0x01" }));
  assert.throws(() => buildHandoff({ ...args, nonce: -1 }));
  assert.throws(() => buildHandoff({ ...args, quote: { ...quote, chainId: 1 } }));
});

test("fresh compilation rejects a corrupted artifact", () => {
  return assert.rejects(async () => {
    const source = await readFile("src/payments/BaseUsdcInvoiceRouter.sol");
    verifyRouterArtifact(source, artifact);
  }, /does not match/);
});

test("fresh compilation rejects altered immutable reference offsets", async () => {
  const source = await readFile("src/payments/BaseUsdcInvoiceRouter.sol");
  const compiled = JSON.parse(await readFile("out-solcjs/BaseUsdcInvoiceRouter.json", "utf8"));
  const references = Object.values(compiled.evm.deployedBytecode.immutableReferences).flat();
  assert.ok(references.length > 0);
  references[0].start++;
  assert.throws(() => verifyRouterArtifact(source, compiled), /does not match/);
});
