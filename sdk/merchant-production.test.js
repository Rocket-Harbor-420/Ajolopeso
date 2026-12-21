import test from "node:test";
import assert from "node:assert/strict";
import { createProductionMerchantClient } from "./merchant-production.js";

const origin = "https://merchant.example";
const key = "a".repeat(43);
const id = "59da52ce-b999-498a-804f-57d776a37446";
test("production client sends bounded order with stable idempotency and no wallet credentials", async () => {
  let call;
  const client = createProductionMerchantClient({ apiOrigin: origin, apiKey: key, fetchImpl: async (url, options) => {
    call = { url: String(url), ...options };
    return Response.json({ id, chainId: 8453, amountAtomic: "10000" });
  } });
  assert.equal((await client.createOrder({ amountAtomic: "10000", idempotencyKey: "order-12345" })).id, id);
  assert.equal(call.url, origin + "/v1/merchant/orders");
  assert.equal(call.headers["idempotency-key"], "order-12345");
  assert.equal(call.redirect, "error");
  assert.deepEqual(JSON.parse(call.body), { amountAtomic: "10000", ttlSeconds: 900 });
  await client.createOrder({ amountAtomic: "10000", description: "  Pedido  ", idempotencyKey: "order-12346" });
  assert.equal(JSON.parse(call.body).description, "Pedido");
  assert.throws(() => client.createOrder({ amountAtomic: "1", description: "x".repeat(161), idempotencyKey: "order-12345" }));
  assert.throws(() => client.createOrder({ amountAtomic: "0", idempotencyKey: "order-12345" }));
  assert.throws(() => client.createOrder({ amountAtomic: "1", idempotencyKey: "short" }));
});
test("refund verification uses API evidence fields and never sends a transfer", async () => {
  let call;
  const client = createProductionMerchantClient({ apiOrigin: origin, apiKey: key, fetchImpl: async (url, options) => {
    call = { url: String(url), ...options }; return Response.json({ state: "confirmed" });
  } });
  await client.verifyRefund(id, "0x" + "1".repeat(64), "0x" + "2".repeat(130));
  assert.equal(call.url, origin + "/v1/merchant/refunds/" + id + "/verify");
  assert.equal(JSON.parse(call.body).payerAuthorization.length, 132);
  assert.equal(JSON.parse(call.body).merchantAuthorization, undefined);
});
test("rejects unsafe origins and does not leak credentials in errors", async () => {
  assert.throws(() => createProductionMerchantClient({ apiOrigin: "http://merchant.example", apiKey: key }));
  assert.throws(() => createProductionMerchantClient({ apiOrigin: "https://merchant.example/path", apiKey: key }));
  const client = createProductionMerchantClient({ apiOrigin: origin, apiKey: key, fetchImpl: async () => { throw new Error(key); } });
  await assert.rejects(client.listOrders(), error => !error.message.includes(key));
});

test("accounting and staff methods use scoped API routes", async () => {
  const calls=[];
  const client=createProductionMerchantClient({apiOrigin:origin,apiKey:key,fetchImpl:async(url,options)=>{
    calls.push({url:String(url),options});return Response.json({ok:true});
  }});
  await client.accountingReport();
  await client.appendAccountingEntry({entryType:"receipt",orderId:id},"accounting-001");
  await client.createStaff("Support","viewer");
  await client.rotateStaff(id);
  await client.revokeStaff(id);
  assert.equal(calls[0].url,origin+"/v1/merchant/accounting");
  assert.equal(calls[1].options.headers["idempotency-key"],"accounting-001");
  assert.equal(calls[2].url,origin+"/v1/merchant/staff");
  assert.equal(calls[3].url,origin+"/v1/merchant/staff/"+id+"/rotate");
  assert.equal(calls[4].url,origin+"/v1/merchant/staff/"+id+"/revoke");
});

test("list and export use the same validated payment-state filters", async () => {
  const calls = [];
  const client = createProductionMerchantClient({ apiOrigin: origin, apiKey: key, fetchImpl: async url => {
    calls.push(new URL(url)); return Response.json({ orders: [], total: 0, truncated: false });
  } });
  const filters = { paymentState: "refund_requested", from: "2026-12-01T00:00:00.000Z",
    to: "2026-12-02T00:00:00.000Z", query: "0x" + "1".repeat(64) };
  await client.listOrders({ ...filters, limit: 10, offset: 20 });
  await client.exportOrders({ ...filters, limit: 100 });
  for (const call of calls) {
    for (const [k, v] of Object.entries({ paymentState: filters.paymentState, from: filters.from,
      to: filters.to, q: filters.query })) assert.equal(call.searchParams.get(k), v);
  }
  assert.equal(calls[0].pathname, "/v1/merchant/orders");
  assert.equal(calls[1].pathname, "/v1/merchant/orders/export.json");
  assert.throws(() => client.listOrders({ paymentState: "unknown" }));
  assert.throws(() => client.listOrders({ from: "yesterday" }));
  assert.throws(() => client.exportOrders({ from: filters.to, to: filters.from }));
  assert.throws(() => client.exportOrders({ limit: 5001 }));
});
