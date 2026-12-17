import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { privateKeyToAccount } from "viem/accounts";
import { inspectRouterInvoice, routerCalls, verifyRouterPayment } from "../src/lib/base-invoice-router.js";
import { paymentAuthorizationMessage } from "../src/lib/payment-authorization.js";

// Public test key and synthetic chain data only. Never used on a live network.
const payer = privateKeyToAccount("0x" + "0".repeat(63) + "1");
const treasury = "0x" + "33".repeat(20), router = "0x" + "44".repeat(20);
const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", code = "0x60016000";
const txHash = "0x" + "55".repeat(32), blockHash = "0x" + "66".repeat(32), id = "0x" + "77".repeat(32);
const word = n => BigInt(n).toString(16).padStart(64, "0");
const addrWord = a => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
const config = { address: router, treasury, runtimeSha256: createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex") };
const urls = ["https://a.example", "https://b.example"];
const order = { id: "order-1", chainId: 8453, tokenAddress: token, recipient: treasury, expectedPayer: payer.address,
  amountAtomic: "123456", orderHash: id, createdAt: "2026-12-17T00:00:00Z", expiresAt: "2026-12-18T00:00:00Z" };
const expiry = Math.floor(Date.parse(order.expiresAt) / 1000);

function transport({ state = 1, finalized = "0x70", corrupt = "" } = {}) {
  return async (url, request) => {
    const { method, params } = JSON.parse(request.body);
    let result;
    if (method === "eth_chainId") result = "0x2105";
    else if (method === "eth_getCode") result = corrupt === "code" && url === urls[1] ? "0x6002" : code;
    else if (method === "eth_getBlockByNumber") result = params[0] === "latest" ? { number: "0x80" } :
      params[0] === "finalized" ? { number: finalized, hash: blockHash } :
      { number: params[0], hash: corrupt === "block" && url === urls[1] ? "0x" + "88".repeat(32) : blockHash, timestamp: "0x" + (BigInt(expiry) - 30n).toString(16) };
    else if (method === "eth_call") {
      const data = params[0].data;
      if (data === "0x61d027b3") result = addrWord(treasury);
      else if (data === "0x5c975abb") result = "0x" + word(0);
      else if (data.startsWith("0xf8a8a076")) result = "0x" + addrWord(payer.address).slice(2) + word(order.amountAtomic) + word(expiry) + word(state);
      else throw Error("unexpected call");
    } else if (method === "eth_getTransactionByHash") result = { hash: txHash, blockHash, from: payer.address, to: router, value: "0x0", input: "0x222ab347" + id.slice(2) };
    else if (method === "eth_getTransactionReceipt") result = { transactionHash: txHash, blockNumber: "0x64", blockHash, status: "0x1", logs: [
      { address: router, topics: ["0x787fcac3b50ab9534e1ef2e289dfa2a75eb9481de9f9061d4773232074751582", id, addrWord(payer.address), addrWord(token)], data: "0x" + word(order.amountAtomic) },
      { address: token, topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", addrWord(payer.address), addrWord(treasury)], data: "0x" + word(order.amountAtomic) },
    ] };
    else throw Error("unexpected method");
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  };
}

test("router instructions bind exact payer, invoice, amount and expiry", () => {
  const calls = routerCalls(order, config);
  assert.equal(calls.create.data, "0x145f0710" + id.slice(2) + addrWord(payer.address).slice(2) + word(order.amountAtomic) + word(expiry));
  assert.equal(calls.approveExact.data, "0x095ea7b3" + addrWord(router).slice(2) + word(order.amountAtomic));
  assert.equal(calls.pay.data, "0x222ab347" + id.slice(2));
  assert.throws(() => routerCalls({ ...order, expectedPayer: treasury }, config));
});

test("checks finalized registration and rejects mismatched code or RPC disagreement", async () => {
  assert.equal((await inspectRouterInvoice({ order, config, urls, fetchImpl: transport() })).state, "ready");
  assert.equal((await inspectRouterInvoice({ order, config, urls, fetchImpl: transport({ state: 0 }) })).state, "awaiting_registration");
  await assert.rejects(() => inspectRouterInvoice({ order, config, urls, fetchImpl: transport({ corrupt: "code" }) }));
  await assert.rejects(() => inspectRouterInvoice({ order, config, urls, fetchImpl: transport({ corrupt: "block" }) }));
});

test("credits only an authorized finalized router payment with both matching events", async () => {
  const signature = await payer.signMessage({ message: paymentAuthorizationMessage(order, txHash) });
  let claims = 0;
  const options = { order, config, urls, transactionHash: txHash, payerAuthorization: signature, fetchImpl: transport(),
    claimTxHash: async () => { claims++; return true; } };
  assert.equal((await verifyRouterPayment({ ...options, fetchImpl: transport({ finalized: "0x60" }) })).state, "pending");
  assert.equal(claims, 0);
  await assert.rejects(() => verifyRouterPayment({ ...options, payerAuthorization: "0x" + "00".repeat(65) }));
  await assert.rejects(() => verifyRouterPayment({ ...options, fetchImpl: transport({ corrupt: "code" }) }));
  assert.equal((await verifyRouterPayment(options)).state, "confirmed");
  assert.equal(claims, 1);
  await assert.rejects(() => verifyRouterPayment({ ...options, claimTxHash: async () => false }), /already_claimed/);
});
