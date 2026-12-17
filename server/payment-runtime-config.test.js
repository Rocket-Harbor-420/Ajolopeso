import assert from "node:assert/strict";
import test from "node:test";
import { EVM_PRODUCTION_NETWORKS } from "../sdk/evm-payment-networks.js";
import { EVM_TESTNETS } from "../sdk/evm-testnets.js";
import { resolvePaymentRuntimeConfig } from "./payment-runtime-config.js";

test("payment runtime defaults to testnet and excludes mainnet", () => {
  const config = resolvePaymentRuntimeConfig({ BASE_SEPOLIA_RPC_URL: "https://base-sepolia.example" });
  assert.equal(config.mode, "testnet");
  assert.equal(config.networkRegistry, EVM_TESTNETS);
  assert.deepEqual(config.rpcUrls, { 84532: "https://base-sepolia.example" });
  assert.equal(config.paymentsPaused, false);
});

test("Arc Testnet is opt-in by its own RPC setting and is ignored by Base mainnet mode", () => {
  const config = resolvePaymentRuntimeConfig({ ARC_TESTNET_RPC_URL: "https://rpc.testnet.arc.io" });
  assert.deepEqual(config.rpcUrls, { 5042002: "https://rpc.testnet.arc.io" });
  assert.equal(config.networkRegistry[5042002].name, "Arc Testnet");
  const production = resolvePaymentRuntimeConfig({ PAYMENT_MODE: "production", PRODUCTION_PAYMENTS_ENABLED: "true", ARC_TESTNET_RPC_URL: "https://rpc.testnet.arc.io", BASE_MAINNET_RPC_URL: "https://base-a.example", BASE_MAINNET_RPC_FALLBACK_URL: "https://base-b.example", MIN_CONFIRMATIONS: "2" });
  assert.deepEqual(production.rpcUrls, { 8453: ["https://base-a.example", "https://base-b.example"] });
  assert.equal(production.networkRegistry[5042002], undefined);
});

test("production mode is closed unless its explicit flag and two distinct HTTPS RPC origins are present", () => {
  const base = {
    PAYMENT_MODE: "production",
    BASE_MAINNET_RPC_URL: "https://primary.example/rpc",
    BASE_MAINNET_RPC_FALLBACK_URL: "https://backup.example/rpc",
    MIN_CONFIRMATIONS: "12",
  };
  assert.throws(() => resolvePaymentRuntimeConfig(base), /PRODUCTION_PAYMENTS_ENABLED=true/);
  assert.throws(() => resolvePaymentRuntimeConfig({ ...base, PRODUCTION_PAYMENTS_ENABLED: "true", BASE_MAINNET_RPC_FALLBACK_URL: "https://primary.example/backup" }), /different origins/);
  assert.throws(() => resolvePaymentRuntimeConfig({ ...base, PRODUCTION_PAYMENTS_ENABLED: "true", BASE_MAINNET_RPC_FALLBACK_URL: "http://backup.example/rpc" }), /HTTPS/);
  assert.throws(() => resolvePaymentRuntimeConfig({ ...base, PRODUCTION_PAYMENTS_ENABLED: "true", MIN_CONFIRMATIONS: "1" }), /at least 2/);

  const config = resolvePaymentRuntimeConfig({ ...base, PRODUCTION_PAYMENTS_ENABLED: "true" });
  assert.equal(config.mode, "production");
  assert.equal(config.networkRegistry, EVM_PRODUCTION_NETWORKS);
  assert.deepEqual(config.rpcUrls, { 8453: ["https://primary.example/rpc", "https://backup.example/rpc"] });
  assert.equal(config.minConfirmations, 12);
  assert.equal(config.paymentsPaused, true, "production starts with payment intake paused unless explicitly enabled");
  const enabled = resolvePaymentRuntimeConfig({ ...base, PRODUCTION_PAYMENTS_ENABLED: "true", PAYMENTS_PAUSED: "false" });
  assert.equal(enabled.paymentsPaused, false);
  assert.throws(() => resolvePaymentRuntimeConfig({ ...base, PRODUCTION_PAYMENTS_ENABLED: "true", PAYMENTS_PAUSED: "yes" }), /PAYMENTS_PAUSED must be either true or false/);
});

test("Arc mainnet is separately opt-in and requires two distinct secure providers", () => {
  const base = { PAYMENT_MODE: "production", PRODUCTION_PAYMENTS_ENABLED: "true", MIN_CONFIRMATIONS: "2",
    BASE_MAINNET_RPC_URL: "https://base-a.example", BASE_MAINNET_RPC_FALLBACK_URL: "https://base-b.example" };
  assert.equal(resolvePaymentRuntimeConfig(base).networkRegistry[5042], undefined);
  const arc = { ...base, ARC_PRODUCTION_PAYMENTS_ENABLED: "true", ARC_MAINNET_RPC_URL: "https://arc-a.example",
    ARC_MAINNET_RPC_FALLBACK_URL: "https://arc-b.example" };
  const result = resolvePaymentRuntimeConfig(arc);
  assert.equal(result.networkRegistry[5042].tokens.usdc.decimals, 6);
  assert.deepEqual(result.rpcUrls[5042], [arc.ARC_MAINNET_RPC_URL, arc.ARC_MAINNET_RPC_FALLBACK_URL]);
  for (const fallback of [undefined, "http://arc-b.example", "https://arc-a.example/other", "https://user:pass@arc-b.example"]) {
    assert.throws(() => resolvePaymentRuntimeConfig({ ...arc, ARC_MAINNET_RPC_FALLBACK_URL: fallback }), /distinct HTTPS/);
  }
  assert.throws(() => resolvePaymentRuntimeConfig({ ...base, ARC_PRODUCTION_PAYMENTS_ENABLED: "yes" }), /must be true or false/);
});
