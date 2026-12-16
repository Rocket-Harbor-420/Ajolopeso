import assert from "node:assert/strict";
import test from "node:test";

class FakeElement {
  constructor() { this.attributes = new Map(); this.children = []; this.isConnected = true; this.disabled = false; }
  attachShadow() { this.shadowRoot = new FakeElement(); return this.shadowRoot; }
  append(...items) { this.children.push(...items); }
  addEventListener() {}
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  dispatchEvent(event) { this.lastEvent = event; return true; }
}

globalThis.HTMLElement = FakeElement;
globalThis.document = { createElement: () => new FakeElement() };
globalThis.customElements = {
  registry: new Map(),
  get(name) { return this.registry.get(name); },
  define(name, constructor) { this.registry.set(name, constructor); },
};
globalThis.CustomEvent = class { constructor(type, options) { this.type = type; Object.assign(this, options); } };
globalThis.ethereum = {
  sent: null,
  sentCalls: 0,
  async request({ method, params }) {
    if (method === "eth_requestAccounts") return ["0x3333333333333333333333333333333333333333"];
    if (method === "eth_chainId") return "0x14a34";
    if (method === "wallet_switchEthereumChain") return null;
    if (method === "eth_sendTransaction") { this.sent = params[0]; this.sentCalls += 1; return `0x${"a".repeat(64)}`; }
    throw new Error(`Unexpected wallet method ${method}`);
  },
};

const calls = [];
const orderId = "c0b4a674-dbc1-4c31-a017-1e68c682e42d";
const tokenAddress = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const transactionHash = `0x${"a".repeat(64)}`;
const order = {
  id: orderId,
  status: "pending",
  chainId: 84532,
  environment: "testnet",
  networkName: "Base Sepolia",
  tokenAddress,
  tokenSymbol: "TST",
  tokenDecimals: 6,
  recipient,
  amountAtomic: "2500000",
  orderNonce: "1",
  orderHash: `0x${"b".repeat(64)}`,
  expectedPayer: "0x3333333333333333333333333333333333333333",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  paymentsPaused: false,
};

let txSubmitted = false;
let postCount = 0;
let currentOrderStatus = "pending";
globalThis.fetch = async (url, options) => {
  calls.push({ url: String(url), options });
  if (options.method === "POST") {
    txSubmitted = true;
    postCount += 1;
    if (postCount > 1) currentOrderStatus = "confirmed";
  }
  const payload = options.method === "POST"
    ? { state: currentOrderStatus, orderId, transactionHash, confirmations: 2, requiredConfirmations: 2 }
    : { ...order, status: currentOrderStatus, submittedTransactionHash: txSubmitted ? transactionHash : null };
  return new Response(JSON.stringify(payload), { status: options.method === "POST" ? 202 : 200 });
};

const { customElements } = globalThis;
await import("./ajolopeso-pay.js?api-widget-test");
const AjolopesoPay = customElements.get("ajolopeso-pay");

test("API-backed widget loads trusted order details and waits for merchant verification", async () => {
  const widget = new AjolopesoPay();
  widget.attributes.set("api-base-url", "https://payments.example/");
  widget.attributes.set("customer-token", "x".repeat(43));
  widget.attributes.set("order-id", orderId);
  widget.connectedCallback();
  await widget.loadApiOrder();

  assert.equal(widget.details.textContent, `2.5 TST · ${recipient} · token ${tokenAddress} · order ${orderId}`);
  assert.equal(widget.button.disabled, false);
  await widget.pay();
  assert.equal(globalThis.ethereum.sentCalls, 1);
  assert.equal(widget.button.disabled, false);
  assert.match(widget.button.textContent, /Check payment status/);
  await widget.pay();
  assert.equal(globalThis.ethereum.sentCalls, 1);
  assert.match(widget.status.textContent, /Use Check payment status/);
  await widget.checkPaymentStatus();
  assert.equal(globalThis.ethereum.sentCalls, 1);
  assert.equal(widget.order.status, "confirmed");
  assert.match(widget.status.textContent, /Payment confirmed/);

  assert.ok(globalThis.ethereum.sent, widget.status.textContent);
  assert.equal(globalThis.ethereum.sent.to, tokenAddress);
  assert.equal(globalThis.ethereum.sent.data.slice(0, 10), "0xa9059cbb");
  assert.equal(globalThis.ethereum.sent.data.slice(74), (2500000).toString(16).padStart(64, "0"));
  assert.ok(calls.some((call) => call.options.method === "POST" && call.url.endsWith(`/v1/public/orders/${orderId}/transactions`)));
  assert.equal(widget.button.disabled, true);
});

test("API-backed widget disables payment while merchant intake is paused", async () => {
  const pausedOrder = { ...order, paymentsPaused: true };
  globalThis.fetch = async () => new Response(JSON.stringify(pausedOrder), { status: 200 });
  const widget = new AjolopesoPay();
  widget.attributes.set("api-base-url", "https://payments.example/");
  widget.attributes.set("customer-token", "y".repeat(43));
  widget.attributes.set("order-id", orderId);
  await widget.loadApiOrder();
  assert.equal(widget.button.disabled, true);
  assert.match(widget.status.textContent, /Payments are paused/);
});

test("production widget signs the order message and submits it without a second transfer", async () => {
  const signature = `0x${"b".repeat(130)}`;
  const productionOrder = { ...order, chainId: 8453, environment: "production", tokenSymbol: "USDC",
    tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" };
  let transfers = 0, signatures = 0;
  globalThis.ethereum = { async request({ method }) {
    if (method === "eth_requestAccounts") return [order.expectedPayer];
    if (method === "eth_chainId") return "0x2105";
    if (method === "eth_getCode") return "0x";
    if (method === "eth_sendTransaction") { transfers++; return transactionHash; }
    if (method === "personal_sign") { signatures++; return signature; }
    throw new Error(method);
  } };
  const submissions = [];
  globalThis.fetch = async (_, options) => {
    if (options.method === "POST") {
      submissions.push(JSON.parse(options.body));
      return new Response(JSON.stringify({ state: "pending", transactionHash }), { status: 202 });
    }
    return new Response(JSON.stringify(productionOrder));
  };
  const widget = new AjolopesoPay();
  widget.attributes.set("api-base-url", "https://payments.example");
  widget.attributes.set("customer-token", "x".repeat(43));
  widget.attributes.set("order-id", orderId);
  await widget.loadApiOrder();
  await widget.pay();
  await widget.checkPaymentStatus();
  assert.equal(transfers, 1);
  assert.equal(signatures, 1);
  assert.deepEqual(submissions, [1, 2].map(() => ({ transactionHash, payerAuthorization: signature })));
});
