import test from "node:test";
import assert from "node:assert/strict";
import { encodeTransfer } from "./ajolopeso-pay.js";
import { verifyAjopPayment, TRANSFER_TOPIC } from "./merchant-verifier.js";

const token = "0x" + "11".repeat(20);
const payer = "0x" + "22".repeat(20);
const recipient = "0x" + "33".repeat(20);
const hash = "0x" + "44".repeat(32);
const word = hex => "0x" + hex.padStart(64, "0");

function scenario() {
  const tx = { hash, from: payer, to: token, value: "0x0", input: encodeTransfer(recipient, 7n) };
  const log = { address: token, topics: [TRANSFER_TOPIC, word(payer.slice(2)), word(recipient.slice(2))], data: word("7") };
  const receipt = { transactionHash: hash, blockNumber: "0x20", status: "0x1", logs: [log] };
  const results = { eth_chainId: "0x66eee", eth_getTransactionByHash: tx, eth_getTransactionReceipt: receipt, eth_blockNumber: "0x21" };
  const claims = new Map();
  const verify = orderId => verifyAjopPayment({
    rpcUrl: "https://rpc.invalid", transactionHash: hash, orderId,
    loadOrder: async id => ({ id, status: "pending", chainId: 421614, tokenAddress: token, payer, recipient, amountAtomic: "7" }),
    fetchImpl: async (_, request) => ({ ok: true, json: async () => ({ result: results[JSON.parse(request.body).method] }) }),
    claimTxHash: async ({ transactionHash, orderId }) => {
      if (claims.has(transactionHash)) return false;
      claims.set(transactionHash, orderId);
      return true;
    },
  });
  return { tx, receipt, log, results, claims, verify };
}

for (const [name, change, expected] of [
  ["wrong chain", s => { s.results.eth_chainId = "0x1"; }, /RPC endpoint/],
  ["wrong asset", s => { s.tx.to = payer; }, /different token/],
  ["wrong recipient", s => { s.tx.input = encodeTransfer(payer, 7n); }, /calldata/],
  ["wrong amount", s => { s.tx.input = encodeTransfer(recipient, 6n); }, /calldata/],
  ["failed receipt", s => { s.receipt.status = "0x0"; }, /did not succeed/],
  ["event amount differs from calldata", s => { s.log.data = word("6"); }, /matching ERC-20 Transfer/],
]) {
  test(name, async () => {
    const s = scenario();
    change(s);
    await assert.rejects(s.verify("first"), expected);
    assert.equal(s.claims.size, 0);
  });
}

test("claims only after confirmation and rejects reuse for another order", async () => {
  const s = scenario();
  s.results.eth_blockNumber = "0x20";
  assert.equal((await s.verify("first")).state, "pending");
  assert.equal(s.claims.size, 0);
  s.results.eth_blockNumber = "0x21";
  assert.equal((await s.verify("first")).state, "confirmed");
  await assert.rejects(s.verify("second"), /already been assigned/);
  assert.deepEqual([...s.claims], [[hash, "first"]]);
});
