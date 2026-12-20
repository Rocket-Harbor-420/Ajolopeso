import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { CHECKOUT_HTML } from "../src/checkout.js";
import { createCheckoutRecovery } from "../src/lib/checkout-recovery.js";

function storage() {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) };
}
const hash = "0x" + "ab".repeat(32);
const path = "/pay/123e4567-e89b-42d3-a456-426614174000";

test("exclusive wallet flow rejects a competing tab and unavailable lock support", async () => {
  const shared = storage();
  const open = () => createCheckoutRecovery({ session: () => shared, shared: () => shared, path });
  let held = false;
  const locks = { async request(key, options, callback) {
    assert.equal(key, open().key);
    assert.equal(options.ifAvailable, true);
    if (held) return callback(null);
    held = true;
    try { return await callback({ name: key }); } finally { held = false; }
  } };
  let release;
  const first = open().exclusive(locks, () => new Promise(resolve => { release = resolve; }));
  await assert.rejects(open().exclusive(locks, () => assert.fail("duplicate wallet flow")), /otro pago/);
  await assert.rejects(open().exclusive(undefined, () => assert.fail("no lock")), /navegador/);
  release("done");
  assert.equal(await first, "done");
  assert.equal(await open().exclusive(locks, async () => "next"), "next");
});

test("reload retains access in the same tab and a shared payment marker without sharing the access token", () => {
  const session = storage(), shared = storage();
  const open = () => createCheckoutRecovery({ session: () => session, shared: () => shared, path });
  assert.equal(open().access("secret").token, "secret");
  open().begin();
  assert.equal(open().access("").token, "secret");
  assert.equal(open().read().phase, "requesting");
  assert.equal(shared.getItem(open().key).includes("secret"), false);
  assert.throws(() => open().begin());
  assert.equal(open().record(hash), true);
  open().rejected();
  assert.equal(open().read().hash, hash);
});

test("storage failures and malformed state fail closed", () => {
  const shared = storage();
  const recovery = createCheckoutRecovery({ session: () => { throw Error(); }, shared: () => shared, path });
  assert.equal(recovery.access("secret").cached, false);
  shared.setItem(recovery.key, "{bad");
  assert.equal(recovery.read().phase, "unavailable");
  assert.throws(() => recovery.begin());
  const unavailable = createCheckoutRecovery({ session: () => shared, shared: () => { throw Error(); }, path });
  assert.throws(() => unavailable.begin());
});

for (const outcome of ["hash", "unknown", "rejected"]) test("checkout payment survives reload: " + outcome, async () => {
  const sessionStorage = storage(), localStorage = storage();
  const order = { id: path.split("/").pop(), status: "pending", chainId: 8453, amountAtomic: "10000",
    recipient: "0x" + "11".repeat(20), expiresAt: new Date(Date.now()+60000).toISOString() };
  const script = CHECKOUT_HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
  function open(fragment) {
    const elements = new Map(), handlers = {};
    const element = id => {
      if (!elements.has(id)) elements.set(id, { value: "", textContent: "", addEventListener() {} });
      return elements.get(id);
    };
    const window = { sessionStorage, localStorage, addEventListener: (type, fn) => { handlers[type] = fn; } };
    const context = { window, document: { getElementById: element }, location: { pathname: path, search: "", hash: fragment },
      history: { replaceState() {} }, URLSearchParams, Date, BigInt, TextEncoder, encodeURIComponent,
      fetch: async () => ({ ok: true, json: async () => order }) };
    runInNewContext(script, context);
    return { context, handlers, element };
  }
  const first = open("#t=access-code");
  first.handlers.load();
  await new Promise(resolve => setImmediate(resolve));
  const provider = { async request() {
    if (outcome === "hash") return hash;
    throw Object.assign(Error("wallet error"), outcome === "rejected" ? { code: 4001 } : {});
  } };
  if (outcome === "hash") assert.equal(await first.context.sendPayment(provider, {}), hash);
  else await assert.rejects(first.context.sendPayment(provider, {}));
  const reloaded = open("");
  reloaded.handlers.load();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reloaded.context.canPay(), outcome === "rejected");
  if (outcome === "hash") assert.equal(reloaded.element("tx").value, hash);
  if (outcome === "unknown") assert.match(reloaded.element("message").textContent, /incierto/);
});
