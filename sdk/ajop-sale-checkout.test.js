import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, keccak256, parseAbi } from "viem";
import { BASE_USDC, prepareAjopPurchase } from "./ajop-sale-checkout.js";

const addr = n => "0x" + n.toString(16).padStart(40, "0");
const entry = n => ({ address: addr(n), runtimeKeccak256: keccak256("0x6000") });
const manifest = { chainId: 8453, sale: entry(1), usdtAdapter: entry(2), usdt: addr(3), router: entry(4) };
const base = { manifest, buyer: addr(5), ajopAmount: 100n * 10n ** 18n };
const approveAbi = parseAbi(["function approve(address,uint256) returns (bool)"]);
function client(overrides = {}) {
  const values = { paused: false, saleStartsAt: 900n, saleEndsAt: 1200n, treasury: addr(6), quoteTokens: 1_000_000n,
    usdt: addr(3), sale: addr(1), router: addr(4), getAmountsIn: [1_006_710n, 1_000_000n],
    decimals: 6, balanceOf: 5_000_000n, allowance: 0n, ...overrides };
  return { getChainId: async () => values.chainId ?? 8453, getBlock: async () => ({ number: 123n, timestamp: 1000n }),
    getCode: async () => values.code ?? "0x6000", readContract: async ({ functionName }) => {
      assert.ok(Object.hasOwn(values, functionName)); return values[functionName];
    } };
}

test("USDC prepares exact approval and sale without sending", async () => {
  const result = await prepareAjopPurchase({ ...base, client: client(), asset: "USDC" });
  assert.equal(result.token, BASE_USDC);
  assert.equal(result.transactions.length, 2);
  assert.deepEqual(decodeFunctionData({ abi: approveAbi, data: result.transactions[0].data }).args, [addr(1), 1_000_000n]);
  assert.equal(result.transactions[1].to, addr(1));
});

test("USDT requires a bounded quote and prepares a limited allowance", async () => {
  const result = await prepareAjopPurchase({ ...base, client: client({ allowance: 1n }), asset: "USDT",
    maxUsdtIn: 1_010_000n, deadline: 1100n });
  assert.equal(result.transactions.length, 3);
  assert.deepEqual(decodeFunctionData({ abi: approveAbi, data: result.transactions[0].data }).args, [addr(2), 0n]);
  assert.deepEqual(decodeFunctionData({ abi: approveAbi, data: result.transactions[1].data }).args, [addr(2), 1_010_000n]);
  assert.equal(result.transactions[2].to, addr(2));
  await assert.rejects(prepareAjopPurchase({ ...base, client: client(), asset: "USDT", maxUsdtIn: 1_000_000n, deadline: 1100n }), /quote/);
});

test("rejects wrong network, changed bytecode, paused sale, wrong adapter and expired quotes", async () => {
  for (const overrides of [{ chainId: 84532 }, { code: "0x6001" }, { paused: true }, { sale: addr(9) }]) {
    await assert.rejects(prepareAjopPurchase({ ...base, client: client(overrides), asset: "USDT", maxUsdtIn: 2_000_000n, deadline: 1100n }));
  }
  await assert.rejects(prepareAjopPurchase({ ...base, client: client(), asset: "USDT", maxUsdtIn: 2_000_000n, deadline: 999n }));
  await assert.rejects(prepareAjopPurchase({ ...base, client: client({ balanceOf: 1n }), asset: "USDC" }), /balance/);
});
