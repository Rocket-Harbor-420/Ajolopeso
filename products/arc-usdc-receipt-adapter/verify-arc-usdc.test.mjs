import test from "node:test";
import assert from "node:assert/strict";
import { ARC_USDC, parseArcArgs, verifyArcUsdc } from "./verify-arc-usdc.mjs";

const recipient = "0x1111111111111111111111111111111111111111";
const sender = "0x2222222222222222222222222222222222222222";
const tx = "0x" + "a".repeat(64);
const block = "0x" + "b".repeat(64);
const topic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const addressTopic = a => "0x" + a.slice(2).padStart(64, "0");
const args = ["--network","testnet","--rpc","https://example.org","--tx",tx,"--recipient",recipient,"--amount","2.50","--confirmations","2"];

function mock({ chain = "0x4cf592", emitter = ARC_USDC, amount = 2500000n, latest = "0x11" } = {}) {
  return async (_, request) => {
    const { method } = JSON.parse(request.body);
    const log = { address: emitter, topics: [topic, addressTopic(sender), addressTopic(recipient)],
      data: "0x" + amount.toString(16).padStart(64,"0"), transactionHash: tx, blockHash: block };
    const results = {
      eth_chainId: chain, eth_getTransactionByHash: { hash: tx, from: sender, to: ARC_USDC },
      eth_getTransactionReceipt: { transactionHash: tx, status: "0x1", blockHash: block, blockNumber: "0x10", logs: [log] },
      eth_blockNumber: latest, eth_getBlockByNumber: { hash: block }
    };
    return { ok: true, json: async () => ({ result: results[method] }) };
  };
}
test("pins Arc testnet USDC contract and decimals", () => {
  const c = parseArcArgs(args);
  assert.equal(c.chainId, 5042002);
  assert.equal(c.tokenAddress, ARC_USDC);
  assert.equal(c.tokenDecimals, 6);
  assert.equal(c.expectedAmount, 2500000n);
});
test("verifies a matching ERC-20 receipt", async () => {
  assert.equal((await verifyArcUsdc(args, mock({chain:"0x" + (5042002).toString(16)}))).status, "verified");
});
test("rejects a wrong chain", async () => {
  assert.equal((await verifyArcUsdc(args, mock({chain:"0x1"}))).code, "chain_id_mismatch");
});
test("rejects other emitters, including the native system emitter", async () => {
  assert.equal((await verifyArcUsdc(args, mock({chain:"0x" + (5042002).toString(16),emitter:"0xfffffffffffffffffffffffffffffffffffffffe"}))).code, "token_transfer_not_found");
});
test("rejects an incorrect amount", async () => {
  assert.equal((await verifyArcUsdc(args, mock({chain:"0x" + (5042002).toString(16),amount:1n}))).code, "underpaid");
});
test("waits for configured confirmations", async () => {
  assert.equal((await verifyArcUsdc(args, mock({chain:"0x" + (5042002).toString(16),latest:"0x10"}))).status, "pending");
});
test("rejects unknown networks and attempts to override the asset", () => {
  assert.throws(() => parseArcArgs([...args,"--token",recipient]));
  assert.throws(() => parseArcArgs(args.map(x => x === "testnet" ? "other" : x)));
});
