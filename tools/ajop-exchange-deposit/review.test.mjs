import test from "node:test";
import assert from "node:assert/strict";
import { AJOP, TRANSFER, reviewAjopDeposit } from "./review.mjs";

const addr = c => "0x" + c.repeat(40);
const word = a => "0x" + a.slice(2).padStart(64, "0");
const tx = "0x" + "a".repeat(64), blockHash = "0x" + "b".repeat(64);
const urls = ["https://first.example", "https://second.example"];
const claim = { chainId: 8453, token: AJOP, transactionHash: tx, logIndex: "7",
  recipient: addr("2"), sender: addr("1"), amountAtomic: "1000000000000000000" };
function fixture(change = () => {}) {
  const log = { address: AJOP, transactionHash: tx, blockHash, blockNumber: "0x64", logIndex: "0x7",
    removed: false, topics: [TRANSFER, word(claim.sender), word(claim.recipient)],
    data: "0x" + BigInt(claim.amountAtomic).toString(16).padStart(64, "0") };
  const receipt = { transactionHash: tx, blockHash, blockNumber: "0x64", status: "0x1", logs: [log] };
  return async (url, options) => {
    const { method, params, id } = JSON.parse(options.body);
    const result = method === "eth_chainId" ? "0x2105" :
      method === "eth_getTransactionReceipt" ? structuredClone(receipt) :
      method === "eth_getBlockByNumber" ? { number: params[0] === "finalized" ? "0x70" : "0x64", hash: blockHash } :
      (() => { throw Error("unexpected method"); })();
    const response = { jsonrpc: "2.0", id, result };
    change(response, method, url, params);
    return { ok: true, json: async () => response };
  };
}

test("verifies an exact finalized transfer without crediting an account", async () => {
  const proof = await reviewAjopDeposit(claim, urls, fixture());
  assert.equal(proof.classification, "CHAIN_TRANSFER_VERIFIED");
  assert.equal(proof.creditApplied, false);
  assert.equal(proof.amountAtomic, claim.amountAtomic);
  assert.equal(proof.blockHash, blockHash);
});

test("rejects a mint, a failed receipt, and a wrong token or recipient", async () => {
  for (const [edit, error] of [
    [r => { r.logs[0].topics[1] = word(addr("0")); }, /mint_is_not_deposit/],
    [r => { r.status = "0x0"; }, /invalid_receipt/],
    [r => { r.logs[0].address = addr("3"); }, /not_ajop_transfer/],
    [r => { r.logs[0].topics[2] = word(addr("3")); }, /transfer_mismatch/],
    [r => { r.logs[0].data = "0x" + "0".repeat(63) + "1"; }, /transfer_mismatch/],
    [r => { r.logs.push(structuredClone(r.logs[0])); }, /log_index_missing_or_duplicate/],
    [r => { r.logs[0].removed = true; }, /not_ajop_transfer/]
  ]) {
    await assert.rejects(reviewAjopDeposit(claim, urls, fixture((v, m) => {
      if (m === "eth_getTransactionReceipt") edit(v.result);
    })), error);
  }
});

test("rejects unfinalized, wrong-chain and conflicting RPC evidence", async () => {
  await assert.rejects(reviewAjopDeposit(claim, urls, fixture((v, m, u, p) => {
    if (m === "eth_getBlockByNumber" && p[0] === "finalized") v.result.number = "0x63";
  })), /not_finalized/);
  await assert.rejects(reviewAjopDeposit(claim, urls, fixture((v, m) => {
    if (m === "eth_chainId") v.result = "0x1";
  })), /wrong_chain/);
  await assert.rejects(reviewAjopDeposit(claim, urls, fixture((v, m, u) => {
    if (m === "eth_getTransactionReceipt" && u === urls[1]) {
      v.result.blockNumber = "0x65";
      v.result.logs[0].blockNumber = "0x65";
    }
  })), /noncanonical_receipt/);
  await assert.rejects(reviewAjopDeposit(claim, urls, fixture((v, m, u) => {
    if (u !== urls[1]) return;
    const otherHash = "0x" + "c".repeat(64);
    if (m === "eth_getTransactionReceipt") {
      v.result.blockHash = otherHash;
      v.result.logs[0].blockHash = otherHash;
    }
    if (m === "eth_getBlockByNumber") v.result.hash = otherHash;
  })), /rpc_disagreement/);
});

test("rejects malformed claims and duplicate RPC origins before network access", async () => {
  const noNetwork = () => { throw Error("network should not be called"); };
  await assert.rejects(reviewAjopDeposit({ ...claim, amountAtomic: "0" }, urls, noNetwork), /invalid_deposit_claim/);
  await assert.rejects(reviewAjopDeposit({ ...claim, token: addr("3") }, urls, noNetwork), /invalid_deposit_claim/);
  await assert.rejects(reviewAjopDeposit(claim, [urls[0], urls[0]], noNetwork), /two_https_origins_required/);
});
