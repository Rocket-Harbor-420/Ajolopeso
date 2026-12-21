import test from "node:test";
import assert from "node:assert/strict";
import { stageReceipts } from "./odoo-receipt-staging.mjs";

const hash = "0x" + "a".repeat(64), blockHash = "0x" + "b".repeat(64);
const recipient = "0x" + "1".repeat(40), sender = "0x" + "2".repeat(40), token = "0x" + "3".repeat(40);
const word = n => "0x" + BigInt(n).toString(16).padStart(64, "0");
const topic = address => "0x" + "0".repeat(24) + address.slice(2);
const order = { orderId: "SO-001", chainId: 8453, transactionHash: hash, recipient,
  asset: "token", token, decimals: 6, amount: "1.25", confirmations: 2 };
function rpcMock({ status = "0x1", latest = "0x65" } = {}) {
  const methods = [];
  const fetchImpl = async (_url, options) => {
    const req = JSON.parse(options.body);
    methods.push(req.method);
    const result = {
      eth_chainId: "0x2105",
      eth_getTransactionByHash: { hash, from: sender, to: token, value: "0x0" },
      eth_getTransactionReceipt: { transactionHash: hash, blockHash, blockNumber: "0x64", status,
        logs: [{ address: token, transactionHash: hash, blockHash, topics: [
          "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", topic(sender), topic(recipient)
        ], data: word(1250000) }] },
      eth_blockNumber: latest, eth_getBlockByNumber: { hash: blockHash }, eth_call: word(6)
    }[req.method];
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
  return { fetchImpl, methods };
}
test("exports a stable review-only CSV after live-shaped receipt verification", async () => {
  const rpc = rpcMock();
  const csv = await stageReceipts([order], [], "https://rpc.example", rpc.fetchImpl);
  assert.match(csv, /"External ID","Order reference","Chain ID"/);
  assert.ok(csv.includes(`"__import__.ajolopeso_evm_8453_${"a".repeat(64)}","SO-001"`));
  assert.ok(csv.includes('"1.25","100","2"'));
  assert.ok(rpc.methods.every(m => /^eth_(chainId|getTransactionByHash|getTransactionReceipt|blockNumber|getBlockByNumber|call)$/.test(m)));
});
test("rejects duplicates within the batch and prior registry before RPC", async () => {
  const rpc = rpcMock();
  await assert.rejects(stageReceipts([order, { ...order, orderId: "SO-002" }], [], "https://rpc.example", rpc.fetchImpl), /duplicate_receipt/);
  await assert.rejects(stageReceipts([order], [{ chainId: 8453, transactionHash: hash.toUpperCase().replace("0X", "0x") }],
    "https://rpc.example", rpc.fetchImpl), /duplicate_receipt/);
  assert.equal(rpc.methods.length, 0);
});
test("supports native receipts without inventing a token contract", async () => {
  const native = { orderId: "SO-NATIVE", chainId: 8453, transactionHash: hash, recipient,
    asset: "native", amount: "0.000000000000000025", confirmations: 2 };
  const fetchImpl = async (_url, options) => {
    const req = JSON.parse(options.body);
    const result = {
      eth_chainId: "0x2105", eth_getTransactionByHash: { hash, from: sender, to: recipient, value: "0x19" },
      eth_getTransactionReceipt: { transactionHash: hash, blockHash, blockNumber: "0x64", status: "0x1", logs: [] },
      eth_blockNumber: "0x65", eth_getBlockByNumber: { hash: blockHash }
    }[req.method];
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
  const csv = await stageReceipts([native], [], "https://rpc.example", fetchImpl);
  assert.ok(csv.includes('"native","","' + recipient + '","0.000000000000000025"'));
});
test("rejects pending, failed, malformed and unsafe input without exporting", async () => {
  await assert.rejects(stageReceipts([order], [], "https://rpc.example", rpcMock({ latest: "0x64" }).fetchImpl), /receipt_pending/);
  await assert.rejects(stageReceipts([order], [], "https://rpc.example", rpcMock({ status: "0x0" }).fetchImpl), /receipt_rejected/);
  await assert.rejects(stageReceipts([{ ...order, orderId: "=1+1" }], [], "https://rpc.example", rpcMock().fetchImpl), /invalid_or_duplicate_order/);
  await assert.rejects(stageReceipts([{ ...order, amount: "1e3" }], [], "https://rpc.example", rpcMock().fetchImpl));
  await assert.rejects(stageReceipts([order], [{ chainId: 0, transactionHash: hash }], "https://rpc.example", rpcMock().fetchImpl), /invalid_receipt_key/);
});
