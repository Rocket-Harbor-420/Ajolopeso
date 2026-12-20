import test from "node:test";
import assert from "node:assert/strict";
import { encodeDeployData, keccak256 } from "viem";
import { factoryHandoff } from "./prepare-ajop-factory-handoff.mjs";

const operator = "0x0000000000000000000000000000000000000001";
const artifact = { contract: { abi: [{ type: "constructor", inputs: [{ name: "operator_", type: "address" }] }],
  evm: { bytecode: { object: "6000" } } } };
const data = encodeDeployData({ abi: artifact.contract.abi, bytecode: "0x6000", args: [operator] });
const review = { chainId: 8453, operator, deployer: operator, creationDataKeccak: keccak256(data), signed: false, broadcast: false,
  providers: [{ predictedAddress: operator, runtimeSha256: "abc" }], quote: { chainId: 8453, signed: false, broadcast: false,
    expiresAt: "2026-12-20T08:00:00Z", fundingShortfallWei: "0", deployerNonce: "9", gasLimitWithBuffer: "100000",
    maxFeePerGasWei: "20", priorityFeePerGasWei: "1", maxTotalFeeEth: "0.00001" } };
test("factory handoff includes only a reviewable unsigned Base transaction", () => {
  const h = factoryHandoff(artifact, review, Date.parse("2026-12-20T07:00:00Z"));
  assert.equal(h.transaction.data, data);
  assert.equal(h.transaction.chainId, "0x2105");
  assert.equal(h.transaction.nonce, "0x9");
  assert.equal(h.broadcast, false);
  assert.equal(h.authorization, false);
});
test("handoff rejects expired, unfunded or altered review", () => {
  assert.throws(() => factoryHandoff(artifact, review, Date.parse("2026-12-20T08:00:00Z")), /Fresh/);
  assert.throws(() => factoryHandoff(artifact, { ...review, quote: { ...review.quote, fundingShortfallWei: "1" } }, 0), /Fresh/);
  assert.throws(() => factoryHandoff(artifact, { ...review, creationDataKeccak: "0x" + "00".repeat(32) }, 0), /differs/);
});
