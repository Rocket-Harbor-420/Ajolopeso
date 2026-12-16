import test from "node:test";
import assert from "node:assert/strict";
import { review, validateOrder, createRpc, transferTopic } from "./review.mjs";

const h = n => "0x" + n.repeat(64);
const a = n => "0x" + n.repeat(40);
const topic = n => "0x" + "0".repeat(24) + n.repeat(40);
const order = { chainId: 421614, txHash: h("a"), recipient: a("2"), payer: a("1"), amountAtomic: "1250", minConfirmations: 3 };
const receipt = { transactionHash: h("a"), blockHash: h("b"), blockNumber: "0x10", status: "0x1", logs: [] };
const tx = { hash: h("a"), blockHash: h("b"), from: a("1"), to: a("2"), value: "0x4e2" };
function mock(overrides = {}) {
  const values = { eth_chainId: "0x66eee", eth_getTransactionReceipt: receipt, eth_blockNumber: "0x12",
    eth_getBlockByNumber: { hash: h("b") }, eth_getTransactionByHash: tx, ...overrides };
  return async method => { if (!(method in values)) throw new Error("unexpected method"); return values[method]; };
}
test("native exact transfer and confirmations", async () => {
  const r = await review(order, mock(), () => "fixed");
  assert.equal(r.status, "COINCIDE");
  assert.equal(r.confirmations, "3");
  assert.equal(r.observedAt, "fixed");
});
test("wrong chain, missing receipt, failed execution and reorg", async () => {
  for (const [overrides, status] of [
    [{ eth_chainId: "0x1" }, "DISCREPANCIA"],
    [{ eth_getTransactionReceipt: null }, "PENDIENTE"],
    [{ eth_getTransactionReceipt: { ...receipt, status: "0x0" } }, "DISCREPANCIA"],
    [{ eth_getBlockByNumber: { hash: h("c") } }, "INCONCLUSO"],
    [{ eth_blockNumber: "0x11" }, "PENDIENTE"],
    [{ eth_getTransactionByHash: { ...tx, value: "0x1" } }, "DISCREPANCIA"],
    [{ eth_getTransactionReceipt: { ...receipt, transactionHash: h("c") } }, "INCONCLUSO"]
  ]) assert.equal((await review(order, mock(overrides))).status, status);
});
test("ERC-20 must match contract, recipient, amount and payer exactly once", async () => {
  const log = { address: a("3"), topics: [transferTopic, topic("1"), topic("2")], data: "0x" + "0".repeat(61) + "4e2" };
  const tokenOrder = { ...order, token: a("3") };
  assert.equal((await review(tokenOrder, mock({ eth_getTransactionReceipt: { ...receipt, logs: [log] } }))).status, "COINCIDE");
  assert.equal((await review(tokenOrder, mock({ eth_getTransactionReceipt: { ...receipt, logs: [log, log] } }))).status, "INCONCLUSO");
  assert.equal((await review(tokenOrder, mock({ eth_getTransactionReceipt: { ...receipt, logs: [{ ...log, address: a("4") }] } }))).status, "DISCREPANCIA");
});
test("invalid inputs and RPC errors never produce a match", async () => {
  assert.throws(() => validateOrder({ ...order, amountAtomic: "1.2" }));
  assert.throws(() => createRpc("http://example.com"));
  assert.equal((await review(order, async () => { throw new Error("offline"); })).status, "INCONCLUSO");
});
