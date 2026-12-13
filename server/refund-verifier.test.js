import assert from "node:assert/strict";
import test from "node:test";
import { verifyMerchantRefund } from "./refund-verifier.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";

const token = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const sender = "0x3333333333333333333333333333333333333333";
const transactionHash = `0x${"d".repeat(64)}`;
const amount = 1000000n;
const word = (value) => value.slice(2).padStart(64, "0");
const input = `0xa9059cbb${word(recipient)}${amount.toString(16).padStart(64, "0")}`;

function mockFetch({ chainId = "0x66eee", to = recipient, eventRecipient = recipient, eventAmount = amount, status = "0x1", head = "0x20" } = {}) {
  const tx = { hash: transactionHash, to: token, from: sender, value: "0x0", input: `0xa9059cbb${word(to)}${amount.toString(16).padStart(64, "0")}` };
  const receipt = {
    transactionHash,
    status,
    blockNumber: "0x20",
    logs: [{ address: token, topics: [TRANSFER_TOPIC, `0x${word(sender)}`, `0x${word(eventRecipient)}`], data: `0x${eventAmount.toString(16).padStart(64, "0")}` }],
  };
  const results = { eth_chainId: chainId, eth_getTransactionByHash: tx, eth_getTransactionReceipt: receipt, eth_blockNumber: head };
  return async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: results[method] }), { status: 200 });
  };
}

function refund() {
  return { id: "a0b4a674-dbc1-4c31-a017-1e68c682e42d", status: "pending", chainId: 421614, tokenAddress: token, recipient, amountAtomic: amount.toString() };
}

test("refund verifier confirms the exact outgoing ERC-20 transfer and records the sender", async () => {
  const result = await verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ head: "0x21" }), minConfirmations: 2 });
  assert.deepEqual(result, { state: "confirmed", transactionHash, senderAddress: sender, blockNumber: "32", confirmations: 2, requiredConfirmations: 2 });
});

test("refund verifier leaves low-confirmation receipts pending", async () => {
  const result = await verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ head: "0x20" }), minConfirmations: 2 });
  assert.equal(result.state, "pending");
});

test("refund verifier rejects a different recipient, amount, network, or reverted transaction", async () => {
  await assert.rejects(verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ to: sender }), minConfirmations: 1 }), /refund_call_mismatch/);
  await assert.rejects(verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ eventRecipient: sender }), minConfirmations: 1 }), /refund_transfer_event_mismatch/);
  await assert.rejects(verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ eventAmount: amount - 1n }), minConfirmations: 1 }), /refund_transfer_event_mismatch/);
  await assert.rejects(verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ chainId: "0x14a34" }), minConfirmations: 1 }), /refund_wrong_network/);
  await assert.rejects(verifyMerchantRefund({ rpcUrl: "https://rpc.example", refund: refund(), transactionHash, fetchImpl: mockFetch({ status: "0x0" }), minConfirmations: 1 }), /refund_transaction_failed/);
});
