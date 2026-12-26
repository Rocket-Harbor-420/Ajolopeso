import test from "node:test";
import assert from "node:assert/strict";
import { discoverInjectedWallets } from "./wallet-provider-discovery.js";

function fakeWindow({ announcements = [], ethereum = null } = {}) {
  const listeners = new Map();
  return {
    Event,
    ethereum,
    listeners,
    addEventListener(type, callback) {
      const entries = listeners.get(type) || new Set();
      entries.add(callback);
      listeners.set(type, entries);
    },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); },
    dispatchEvent(event) {
      if (event.type === "eip6963:requestProvider") {
        queueMicrotask(() => {
          for (const detail of announcements) {
            for (const callback of listeners.get("eip6963:announceProvider") || []) callback({ detail });
          }
        });
      }
      return true;
    },
  };
}

test("discovers multiple EIP-6963 providers and preserves names as inert text", async () => {
  const first = { request: async () => null };
  const second = { request: async () => null };
  const windowRef = fakeWindow({ announcements: [
    { info: { uuid: "wallet-a", name: "MetaMask <script>" }, provider: first },
    { info: { uuid: "wallet-b", name: "Trust Wallet" }, provider: second },
  ] });

  const wallets = await discoverInjectedWallets({ windowRef, timeoutMs: 1 });

  assert.deepEqual(wallets.map(({ id, name, source }) => ({ id, name, source })), [
    { id: "wallet-a", name: "MetaMask <script>", source: "eip6963" },
    { id: "wallet-b", name: "Trust Wallet", source: "eip6963" },
  ]);
  assert.equal(wallets[0].provider, first);
  assert.equal(wallets[1].provider, second);
  assert.equal(windowRef.listeners.get("eip6963:announceProvider").size, 0);
});

test("ignores invalid announcements and deduplicates wallet UUIDs", async () => {
  const provider = { request: async () => null };
  const otherProvider = { request: async () => null };
  const windowRef = fakeWindow({ announcements: [
    { info: { uuid: "one", name: "First" }, provider },
    { info: { uuid: "one", name: "Duplicate" }, provider: otherProvider },
    { info: { uuid: "bad" }, provider: {} },
    { info: { name: "No UUID" }, provider },
  ] });

  const wallets = await discoverInjectedWallets({ windowRef, timeoutMs: 1 });

  assert.equal(wallets.length, 2);
  assert.equal(wallets[0].name, "First");
  assert.equal(wallets[0].provider, provider);
  assert.equal(wallets[1].id, "eip6963-2");
});

test("uses injected EIP-1193 fallback providers if no EIP-6963 wallet announces", async () => {
  const first = { name: "MetaMask", request: async () => null };
  const second = { name: "Coinbase Wallet", request: async () => null };
  const wallets = await discoverInjectedWallets({
    windowRef: fakeWindow({ ethereum: { providers: [first, first, second] } }),
    timeoutMs: 1,
  });

  assert.deepEqual(wallets.map(({ id, name, source }) => ({ id, name, source })), [
    { id: "injected-1", name: "MetaMask", source: "eip1193-fallback" },
    { id: "injected-2", name: "Coinbase Wallet", source: "eip1193-fallback" },
  ]);
});

test("returns no wallet for missing or invalid providers", async () => {
  assert.deepEqual(await discoverInjectedWallets({ windowRef: fakeWindow({ ethereum: {} }), timeoutMs: 0 }), []);
  assert.deepEqual(await discoverInjectedWallets({ windowRef: null, timeoutMs: 0 }), []);
});
