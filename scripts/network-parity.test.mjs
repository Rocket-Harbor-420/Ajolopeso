import test from "node:test";
import assert from "node:assert/strict";
import { EVM_TESTNETS } from "../sdk/evm-testnets.js";
import { EVM_PAYMENT_NETWORKS, EVM_PRODUCTION_NETWORKS, getEvmPaymentNetwork } from "../sdk/evm-payment-networks.js";

test("network registry keys match declared chain IDs with no collisions", () => {
  for (const [id, network] of Object.entries(EVM_TESTNETS)) assert.equal(network.chainId, Number(id));
  for (const [id, network] of Object.entries(EVM_PRODUCTION_NETWORKS)) assert.equal(network.chainId, Number(id));
  assert.equal(Object.keys(EVM_PAYMENT_NETWORKS).length, Object.keys(EVM_TESTNETS).length + Object.keys(EVM_PRODUCTION_NETWORKS).length);
});

test("production registry explicitly enables Base native USDC only", () => {
  assert.deepEqual(Object.keys(EVM_PRODUCTION_NETWORKS), ["8453"]);
  assert.deepEqual(Object.keys(EVM_PRODUCTION_NETWORKS[8453].tokens), ["usdc"]);
  assert.equal(EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.symbol, "USDC");
  assert.equal(EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.decimals, 6);
  assert.match(EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address, /^0x[0-9a-fA-F]{40}$/);
});

test("default verifier lookup remains testnet-only and production is explicit", () => {
  assert.throws(() => getEvmPaymentNetwork(8453), /not in the enabled/);
  assert.equal(getEvmPaymentNetwork(8453, EVM_PRODUCTION_NETWORKS).environment, "production");
  assert.equal(getEvmPaymentNetwork(84532).name, "Base Sepolia");
});
