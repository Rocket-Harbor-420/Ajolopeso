import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, parseAbi } from "viem";
import { prepareBudgetAction } from "./prepare-ajop-budget-action.mjs";

const vault = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const abi = parseAbi([
  "function propose(address recipient, uint256 amount, bytes32 descriptionHash) returns (uint256)",
  "function castVote(uint256 id, bool support)", "function execute(uint256 id)"
]);
test("encodes exact USDC units and a public description hash without signing", () => {
  const tx = prepareBudgetAction({ action: "propose", budgetVault: vault, recipient, usdc: "12.345678", description: "Presupuesto de soporte v1" });
  const decoded = decodeFunctionData({ abi, data: tx.data });
  assert.equal(decoded.functionName, "propose");
  assert.equal(decoded.args[1], 12345678n);
  assert.equal(decoded.args[2], tx.review.descriptionHash);
  assert.equal(tx.to, vault); assert.equal(tx.chainId, 8453); assert.equal(tx.signed, false); assert.equal(tx.broadcast, false);
});
test("encodes explicit votes and execution IDs", () => {
  for (const input of [{ action: "castVote", budgetVault: vault, id: "2", support: false },
    { action: "execute", budgetVault: vault, id: "2" }]) {
    const tx = prepareBudgetAction(input);
    const decoded = decodeFunctionData({ abi, data: tx.data });
    assert.equal(decoded.functionName, input.action); assert.equal(decoded.args[0], 2n);
    if (input.action === "castVote") assert.equal(decoded.args[1], false);
  }
});
test("rejects malformed amounts, recipients, IDs and unexpected fields", () => {
  const p = { action: "propose", budgetVault: vault, recipient, usdc: "1", description: "Budget" };
  for (const change of [{ usdc: "0" }, { usdc: "1.0000001" }, { usdc: "1e3" }, { recipient: vault },
    { description: " " }, { privateKey: "never accepted" }]) assert.throws(() => prepareBudgetAction({ ...p, ...change }));
  assert.throws(() => prepareBudgetAction({ action: "castVote", budgetVault: vault, id: "0", support: true }));
  assert.throws(() => prepareBudgetAction({ action: "castVote", budgetVault: vault, id: "1", support: "yes" }));
});
