import test from "node:test";
import assert from "node:assert/strict";
import { verifyPilotSettlement } from "./verify-base-pilot-settlement.mjs";
import { verifyCommercialReceipt } from "./verify-base-commercial-receipt.mjs";

const payer = "0x1111111111111111111111111111111111111111";
const recipient = "0x556ca364ea9512fca9e501349630eff15f16b9a9";
const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const txHash = "0x" + "a".repeat(64), blockHash = "0x" + "b".repeat(64);
const topic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const word = a => a.slice(2).padStart(64, "0");
const order = { id: "12345678-1234-1234-1234-123456789abc", status: "confirmed", chainId: 8453,
  tokenAddress: token, recipient, payer, amountAtomic: "10000", transactionHash: txHash, confirmedBlock: "256" };
const urls = ["https://one.example", "https://two.example"];
function mock({ mismatch = false, unfinalized = false, duplicate = false, wrongChain = false, amount = 10000n } = {}) {
  return async (url, init) => {
    const { method, params } = JSON.parse(init.body);
    const bh = mismatch && url === urls[1] ? "0x" + "c".repeat(64) : blockHash;
    const log = { address: token, topics: [topic, "0x" + word(payer), "0x" + word(recipient)],
      data: "0x" + amount.toString(16).padStart(64, "0"), logIndex: "0x1" };
    const values = {
      eth_chainId: wrongChain ? "0x1" : "0x2105",
      eth_getTransactionByHash: { hash: txHash, from: payer, to: token, value: "0x0", blockNumber: "0x100", blockHash: bh,
        input: "0xa9059cbb" + word(recipient) + amount.toString(16).padStart(64, "0") },
      eth_getTransactionReceipt: { transactionHash: txHash, status: "0x1", blockNumber: "0x100", blockHash: bh, logs: duplicate ? [log, log] : [log] },
      eth_getBlockByNumber: params[0] === "finalized" ? { number: unfinalized ? "0xff" : "0x101", hash: "0x" + "d".repeat(64) }
        : { number: "0x100", hash: bh }
    };
    assert.ok(Object.hasOwn(values, method));
    return Response.json({ jsonrpc: "2.0", id: 1, result: values[method] });
  };
}
test("checks finalized pilot settlement without recognizing revenue", async () => {
  const proof = await verifyPilotSettlement(order, payer, urls, mock());
  assert.equal(proof.chainSettlementVerified, true);
  assert.equal(proof.externalAttributionVerified, false);
  assert.equal(proof.revenueRecognized, false);
  assert.equal(proof.logIndex, "1");
});

test("verifies exact commercial amounts while requiring external attribution", async () => {
  const claim = { invoiceId: "INV-2026-001", chainId: 8453, currency: "USDC", paymentMethod: "direct",
    expectedPayer: payer, amountAtomic: "123456789", transactionHash: txHash, confirmedBlock: "256" };
  const proof = await verifyCommercialReceipt(claim, urls, mock({ amount: 123456789n }));
  assert.equal(proof.amountAtomic, "123456789");
  assert.equal(proof.classification, "PENDING_ATTRIBUTION");
  assert.equal(proof.revenueRecognized, false);
  assert.equal(proof.broadcast, false);
  await assert.rejects(verifyCommercialReceipt(claim, urls, mock()), /mismatch/);
  for (const amountAtomic of ["0", "-1", "1.2", (2n ** 256n).toString()])
    await assert.rejects(verifyCommercialReceipt({ ...claim, amountAtomic }, urls, mock()), /invalid_transfer_claim/);
  await assert.rejects(verifyCommercialReceipt({ ...claim, chainId: 1 }, urls, mock()), /invalid_commercial_claim/);
  await assert.rejects(verifyCommercialReceipt({ ...claim, expectedPayer: recipient }, urls, mock()), /invalid_transfer_claim/);
});
test("rejects mismatches, unfinalized blocks, duplicate logs and wrong chain", async () => {
  for (const bad of [{ mismatch: true }, { unfinalized: true }, { duplicate: true }, { wrongChain: true }])
    await assert.rejects(verifyPilotSettlement(order, payer, urls, mock(bad)));
  await assert.rejects(verifyPilotSettlement({ ...order, status: "pending" }, payer, urls, mock()), /invalid_pilot_order/);
  await assert.rejects(verifyPilotSettlement(order, recipient, urls, mock()), /invalid_pilot_order/);
  await assert.rejects(verifyPilotSettlement(order, payer, [urls[0], urls[0]], mock()), /two_https_origins/);
});
