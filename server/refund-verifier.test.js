import assert from "node:assert/strict";
import test from "node:test";
import { verifyMerchantRefund } from "./refund-verifier.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { EVM_PRODUCTION_NETWORKS } from "../sdk/evm-payment-networks.js";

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
  return { id: "a0b4a674-dbc1-4c31-a017-1e68c682e42d", status: "pending", chainId: 421614, tokenAddress: token, recipient, merchantPaymentAddress: sender, amountAtomic: amount.toString() };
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

test("refund verifier rejects a transfer from a wallet other than the original merchant recipient", async () => {
  await assert.rejects(verifyMerchantRefund({
    rpcUrl: "https://rpc.example", refund: { ...refund(), merchantPaymentAddress: recipient },
    transactionHash, fetchImpl: mockFetch({ head: "0x21" }),
  }), /refund_sender_mismatch/);
  await assert.rejects(verifyMerchantRefund({
    rpcUrl: "https://rpc.example", refund: { ...refund(), merchantPaymentAddress: null },
    transactionHash, fetchImpl: mockFetch(),
  }), /refund_merchant_payment_address_invalid/);
});

function productionScenario({ finalized = "0x20", disagree = false, canonicalHash } = {}) {
  const usdc = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address.toLowerCase();
  const blockHash = `0x${"a".repeat(64)}`;
  const tx = { hash: transactionHash, blockHash, to: usdc, from: sender, value: "0x0", input };
  const receipt = {
    transactionHash, blockHash, status: "0x1", blockNumber: "0x20",
    logs: [{ address: usdc, topics: [TRANSFER_TOPIC, `0x${word(sender)}`, `0x${word(recipient)}`], data: `0x${amount.toString(16).padStart(64, "0")}` }],
  };
  const fetchImpl = async (url, init) => {
    const { id, method, params } = JSON.parse(init.body);
    const result = method === "eth_chainId" ? "0x2105"
      : method === "eth_getTransactionByHash" ? tx
      : method === "eth_getTransactionReceipt" ? { ...receipt, ...(disagree && url.includes("second") ? { status: "0x0" } : {}) }
      : method === "eth_getBlockByNumber" ? (params[0] === "latest" ? { number: "0x21" }
        : params[0] === "finalized" ? { number: finalized }
        : { number: "0x20", hash: canonicalHash || blockHash })
      : null;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
  };
  return {
    rpcUrl: ["https://first.example", "https://second.example"], transactionHash, fetchImpl,
    refund: { ...refund(), chainId: 8453, tokenAddress: usdc },
    networkRegistry: EVM_PRODUCTION_NETWORKS, minConfirmations: 2,
  };
}

test("production refunds require independent RPCs, agreement, canonicality and finality", async () => {
  const options = productionScenario();
  await assert.rejects(verifyMerchantRefund({ ...options, rpcUrl: "https://first.example" }), /rpc_independent_endpoints_required/);
  assert.equal((await verifyMerchantRefund(options)).finalityStatus, "finalized");
  assert.equal((await verifyMerchantRefund(productionScenario({ disagree: true }))).finalityStatus, "rpc_disagreement");
  assert.equal((await verifyMerchantRefund(productionScenario({ finalized: "0x1f" }))).finalityStatus, "awaiting_finality");
  assert.equal((await verifyMerchantRefund(productionScenario({ canonicalHash: `0x${"b".repeat(64)}` }))).finalityStatus, "canonicality_pending");
});
