import test from "node:test";
import assert from "node:assert/strict";
import { paymentAuthorizationMessage, requestPaymentAuthorization } from "./payment-authorization.js";

const account = `0x${"11".repeat(20)}`;
const hash = `0x${"22".repeat(32)}`;
const signature = `0x${"33".repeat(65)}`;
const order = { id: "order-1", chainId: 8453, tokenAddress: account, recipient: account,
  amountAtomic: "1000000", orderHash: `0x${"44".repeat(32)}` };

test("payment authorization binds order, network, amount, recipient and transaction", () => {
  const message = paymentAuthorizationMessage(order, hash);
  for (const field of [order.id, "8453", account, order.amountAtomic, order.orderHash, hash]) assert.ok(message.includes(field));
  assert.notEqual(message, paymentAuthorizationMessage({ ...order, id: "order-2" }, hash));
  assert.throws(() => paymentAuthorizationMessage(order, "0x123"));
});

test("wallet request signs only the exact message and rejects malformed signatures", async () => {
  const calls = [];
  const provider = { async request(args) { calls.push(args); return args.method === "eth_requestAccounts" ? [account] : signature; } };
  assert.equal(await requestPaymentAuthorization(provider, order, hash), signature);
  assert.deepEqual(calls.map(c => c.method), ["eth_requestAccounts", "personal_sign"]);
  assert.equal(Buffer.from(calls[1].params[0].slice(2), "hex").toString(), paymentAuthorizationMessage(order, hash));
  assert.equal(calls[1].params[1], account);
  await assert.rejects(requestPaymentAuthorization({ request: async a => a.method === "eth_requestAccounts" ? [account] : "0x12" }, order, hash));
});
