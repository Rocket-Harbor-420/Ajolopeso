import test from "node:test";
import assert from "node:assert/strict";
import { NETWORK_REFERENCES, verifyNetworkReferences } from "./verify-network-references.mjs";

function mockClient({ chainId = 42161, noCodeAt, decimals = 6, disabledFee } = {}) {
  return {
    async getChainId() { return chainId; },
    async getBytecode({ address }) { return address === noCodeAt ? "0x" : "0x6000"; },
    async readContract({ functionName, args }) {
      if (functionName === "decimals") return decimals;
      if (functionName === "feeAmountTickSpacing") return args[0] === disabledFee ? 0 : 60;
      throw new Error(`Unexpected read: ${functionName}`);
    },
  };
}

test("Arbitrum One references require expected chain, code, USDT0 decimals and enabled pool tiers", async () => {
  const result = await verifyNetworkReferences(mockClient(), NETWORK_REFERENCES[0]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

test("reference verification stops on a mismatched chain", async () => {
  const result = await verifyNetworkReferences(mockClient({ chainId: 1 }), NETWORK_REFERENCES[0]);
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /chain ID 1/);
});

test("reference verification reports missing bytecode, wrong token decimals and disabled fee tiers", async () => {
  const one = NETWORK_REFERENCES[0];
  const result = await verifyNetworkReferences(
    mockClient({ noCodeAt: one.contracts[2].address, decimals: 18, disabledFee: 500 }),
    one,
  );
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("no hay bytecode")));
  assert.ok(result.errors.some((error) => error.includes("decimales 18")));
  assert.ok(result.errors.some((error) => error.includes("fee tier 500")));
});
