import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { CHECKOUT_HTML } from "../src/checkout.js";

const navigator = { locks: { async request(_key, _options, callback) { return await callback({}); } } };

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
}

test("checkout displays nonzero sub-satoshi ETH fees without truncation", () => {
  const script = CHECKOUT_HTML.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  const formatter = script?.match(/function ethFeeLabel\(v\)\{[^}]+\}/)?.[0];
  assert.ok(formatter);
  const format = runInNewContext(`(${formatter})`, { BigInt });
  assert.equal(format("1"), "0.000000000000000001");
  assert.equal(format("1000000000000000"), "0.001");
  assert.equal(format("0"), "0");
});

for (const scenario of ["unchanged", "changed order", "changed wallet", "changed chain"]) test(`buyer checkout: ${scenario}`, async () => {
  const account = `0x${"22".repeat(20)}`;
  const recipient = `0x${"33".repeat(20)}`;
  const orderId = "123e4567-e89b-42d3-a456-426614174000";
  const customerToken = "customer-order-secret-abcdefghijklmnopqrstuvwxyz";
  const txHash = `0x${"55".repeat(32)}`;
  const order = {
    id: orderId,
    status: "pending",
    chainId: 8453,
    tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    recipient,
    merchantName: "Tienda de prueba",
    description: "<b>Pedido 123</b>",
    amountAtomic: "12345678",
    orderHash: `0x${"44".repeat(32)}`,
    expectedPayer: account,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    paymentsPaused: false,
    transactionHash: null,
    submittedTransactionHash: null,
  };
  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) elements.set(id, { id, textContent: "", className: "", hidden: false, disabled: false, value: "", href: "", handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; } });
    return elements.get(id);
  };
  let loadHandler;
  const walletCalls = [];
  let postedTransaction;
  let reads = 0;
  const window = {
    sessionStorage: storage(), localStorage: storage(),
    ethereum: {
      async request({ method, params }) {
        walletCalls.push({ method, params });
        if (method === "eth_requestAccounts") return [account];
        if (method === "eth_chainId") return scenario === "changed chain" && reads > 1 ? "0x1" : "0x2105";
        if (method === "eth_accounts") return scenario === "changed wallet" ? [`0x${"77".repeat(20)}`] : [account];
        if (method === "eth_getCode") return "0x";
        if (method === "eth_call" && params[0].data.startsWith("0x70a08231")) return `0x${BigInt(order.amountAtomic).toString(16).padStart(64, "0")}`;
        if (method === "eth_call" && params[0].to === "0x420000000000000000000000000000000000000F" && params[0].data.startsWith("0xf1c7a58b")) return "0x10";
        if (method === "eth_call" && params[0].to === "0x420000000000000000000000000000000000000F" && params[0].data.startsWith("0x275aedd2")) return "0x2";
        if (method === "eth_call") return `0x${"0".repeat(63)}1`;
        if (method === "eth_estimateGas") return "0x5208";
        if (method === "eth_getBlockByNumber") return { baseFeePerGas: "0x3b9aca00" };
        if (method === "eth_maxPriorityFeePerGas") return "0x1";
        if (method === "eth_getBalance") return "0x1000000000000000";
        if (method === "eth_sendTransaction") return txHash;
        if (method === "personal_sign") return `0x${"11".repeat(65)}`;
        throw new Error(`Unexpected wallet method ${method}`);
      },
    },
    addEventListener(type, fn) { if (type === "load") loadHandler = fn; },
  };
  const fetch = async (url, options = {}) => {
    assert.equal(String(url).includes(customerToken), false, "the capability token stays out of the request URL");
    assert.equal(options.headers.Authorization, `Bearer ${customerToken}`);
    if (options.method === "POST") {
      postedTransaction = JSON.parse(options.body).transactionHash;
      assert.equal(JSON.parse(options.body).payerAuthorization, `0x${"11".repeat(65)}`);
      return { ok: true, json: async () => ({ state: "confirmed", orderId, transactionHash: txHash }) };
    }
    reads++;
    return { ok: true, json: async () => scenario === "changed order" && reads > 1 ? { ...order, recipient: `0x${"77".repeat(20)}` } : order };
  };
  const script = CHECKOUT_HTML.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  runInNewContext(script, {
    window, navigator,
    document: { getElementById: getElement },
    location: { pathname: `/pay/${orderId}`, search: "", hash: `#t=${customerToken}`, origin: "https://staging.example" },
    history: { replaceState(_state, _title, url) { assert.equal(url, `/pay/${orderId}`); } },
    URLSearchParams,
    Date,
    BigInt,
    TextEncoder,
    encodeURIComponent,
    fetch,
    console,
  });
  assert.equal(typeof loadHandler, "function", "window load handler is registered");
  await loadHandler();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(getElement("amount").textContent, "12.345678 USDC", `message=${getElement("message").textContent} loading=${getElement("loading").textContent}`);
  assert.equal(getElement("merchant-name").textContent, "Tienda de prueba");
  assert.equal(getElement("order-description").textContent, "<b>Pedido 123</b>");
  assert.equal(getElement("description-row").hidden, false);
  assert.equal(getElement("pay").disabled, false);
  assert.match(CHECKOUT_HTML, /Estimación de tarifa de red/);
  assert.match(CHECKOUT_HTML, /límite superior de tarifa L1/);
  assert.match(CHECKOUT_HTML, /La cartera muestra el total antes de confirmar/);
  await getElement("pay").handlers.click();
  if (scenario !== "unchanged") {
    assert.equal(walletCalls.some(call => call.method === "eth_sendTransaction"), false);
    assert.equal(postedTransaction, undefined);
    assert.match(getElement("message").textContent, /No se envio la transferencia/);
    return;
  }
  assert.match(getElement("fee").textContent, /L2 \+ límite superior L1 \+ operador/);
  const l1FeeCall = walletCalls.find((call) => call.method === "eth_call" && call.params[0].to === "0x420000000000000000000000000000000000000F" && call.params[0].data.startsWith("0xf1c7a58b"));
  assert.ok(l1FeeCall, "the checkout queries Base's L1 fee upper-bound method");
  assert.equal(BigInt(`0x${l1FeeCall.params[0].data.slice(10)}`), 300n, "the estimate uses a conservative transaction-size bound");
  const operatorFeeCall = walletCalls.find((call) => call.method === "eth_call" && call.params[0].to === "0x420000000000000000000000000000000000000F" && call.params[0].data.startsWith("0x275aedd2"));
  assert.ok(operatorFeeCall, "the checkout queries the current operator fee");
  const sent = walletCalls.find((call) => call.method === "eth_sendTransaction");
  assert.ok(walletCalls.find((call) => call.method === "personal_sign"), "the payer associates the payment with this order");
  assert.ok(sent);
  assert.equal(sent.params[0].to, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
  assert.equal(sent.params[0].from, account);
  assert.equal(sent.params[0].value, "0x0");
  assert.ok(sent.params[0].data.startsWith("0xa9059cbb"));
  assert.equal(sent.params[0].data.includes("09502f9000"), false, "the data is a transfer, not an approval");
  assert.equal(postedTransaction, txHash);
  assert.equal(getElement("message").textContent, "Pago confirmado en Base. Guarda el hash como comprobante.");
  assert.match(getElement("explorer").href, new RegExp(txHash));
});

for (const scenario of ["ready", "unregistered", "changed after approval", "fee unavailable before approval", "fee unavailable after approval", "insufficient USDC"]) test(`router checkout: ${scenario}`, async () => {
  const payer = "0x" + "22".repeat(20), router = "0x" + "44".repeat(20), recipient = "0x" + "33".repeat(20);
  const token = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", hash = "0x" + "55".repeat(32), orderHash = "0x" + "66".repeat(32);
  const word = v => BigInt(v).toString(16).padStart(64, "0");
  const order = { id: "123e4567-e89b-42d3-a456-426614174000", status: "pending", chainId: 8453, tokenAddress: token,
    recipient, expectedPayer: payer, amountAtomic: "123456", orderHash, expiresAt: new Date(Date.now() + 60000).toISOString(),
    paymentMethod: "base-invoice-router", routerAddress: router, routerState: scenario === "unregistered" ? "awaiting_registration" : "ready",
    routerPayment: { approveExact: { to: token, data: "0x095ea7b3" + router.slice(2).padStart(64, "0") + word(123456) },
      pay: { to: router, data: "0x222ab347" + orderHash.slice(2) } } };
  const elements = new Map(), sent = [], estimates = []; let loadHandler, allowance = 0n;
  const element = id => {
    if (!elements.has(id)) elements.set(id, { textContent: "", value: "", handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; } });
    return elements.get(id);
  };
  const window = { sessionStorage: storage(), localStorage: storage(), addEventListener(type, fn) { if (type === "load") loadHandler = fn; }, ethereum: { async request({ method, params }) {
    if (["eth_requestAccounts", "eth_accounts"].includes(method)) return [payer];
    if (method === "eth_chainId") return "0x2105";
    if (method === "eth_getCode") return "0x";
    if (method === "eth_call" && params[0].data.startsWith("0x70a08231")) return "0x" + word(scenario === "insufficient USDC" ? 0 : 123456);
    if (method === "eth_call" && params[0].to === "0x420000000000000000000000000000000000000F") return "0x1";
    if (method === "eth_call") return "0x" + word(allowance);
    if (method === "eth_estimateGas") {
      estimates.push(params[0]);
      if (scenario === "fee unavailable before approval" || (scenario === "fee unavailable after approval" && sent.length)) throw Error("RPC unavailable");
      return "0x5208";
    }
    if (method === "eth_getBlockByNumber") return { baseFeePerGas: "0x2" };
    if (method === "eth_maxPriorityFeePerGas") return "0x1";
    if (method === "eth_getTransactionReceipt") return { status: "0x1" };
    if (method === "personal_sign") return "0x" + "11".repeat(65);
    if (method === "eth_sendTransaction") { sent.push(params[0]); if (sent.length === 1) allowance = 123456n; return hash; }
    throw Error("unexpected " + method);
  } } };
  const fetch = async (_url, opts) => ({ ok: true, json: async () => opts.method === "POST" ? { state: "confirmed" } :
    scenario === "changed after approval" && sent.length ? { ...order, recipient: "0x" + "77".repeat(20) } : order });
  const script = CHECKOUT_HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, { window, navigator, document: { getElementById: element }, location: { pathname: `/pay/${order.id}`, search: "", hash: "#t=token" },
    history: { replaceState() {} }, URLSearchParams, Date, BigInt, TextEncoder, encodeURIComponent, fetch });
  loadHandler(); await new Promise(resolve => setImmediate(resolve));
  await element("pay").handlers.click();
  if (["unregistered", "fee unavailable before approval", "insufficient USDC"].includes(scenario)) assert.equal(sent.length, 0);
  else if (["changed after approval", "fee unavailable after approval"].includes(scenario)) assert.equal(sent.length, 1);
  else {
    assert.equal(sent.length, 2);
    assert.equal(sent[0].to, token); assert.equal(sent[0].data, order.routerPayment.approveExact.data);
    assert.equal(sent[1].to, router); assert.equal(sent[1].data, order.routerPayment.pay.data);
    assert.deepEqual(estimates.map(tx => tx.data), [order.routerPayment.approveExact.data, order.routerPayment.pay.data]);
    assert.match(element("fee").textContent, /Pago ≈ .*L2 \+ límite superior L1 \+ operador/);
    assert.match(element("message").textContent, /Pago confirmado/);
  }
});

test("checkout renders each recorded payment state without HTML injection", () => {
  const script = CHECKOUT_HTML.match(/function showPaymentState\(state\)\{[^\n]+/)?.[0];
  assert.ok(script);
  const element = { textContent: "" };
  const showState = runInNewContext("(" + script + ")", { $: () => element, translate: value => value });
  for (const [state, label] of Object.entries({ pending: "Pendiente de pago", in_review: "En revisión",
    confirmed: "Confirmado", expired: "Vencido", cancelled: "Cancelado",
    refund_requested: "Devolución solicitada", refunded: "Reembolsado", unknown: "Estado desconocido" })) {
    showState(state);
    assert.equal(element.textContent, label);
  }
});
