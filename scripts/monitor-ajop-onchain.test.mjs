import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeFunctionResult, keccak256, parseAbi } from "viem";
import { monitorAjop } from "./monitor-ajop-onchain.mjs";

const roles = ["factory", "token", "sale", "proceeds", "liquidity", "budget"];
const addresses = Object.fromEntries(roles.map((r, i) => [r, "0x" + String(i + 1).repeat(40)]));
const operator = "0x" + "7".repeat(40), lpRecipient = "0x" + "8".repeat(40);
const code = "0x6000", hash = keccak256(code);
const config = { addresses, operator, lpRecipient, expectPaused: true, maxFinalizedAgeSeconds: 3600,
  dependencyHashes: { usdc: hash, router: hash },
  codeHashes: Object.fromEntries(roles.map(r => [r, hash])) };
const abi = parseAbi([
  "function operator() view returns (address)", "function launched() view returns (bool)",
  "function totalSupply() view returns (uint256)", "function paused() view returns (bool)",
  "function ajop() view returns (address)", "function treasury() view returns (address)",
  "function sale() view returns (address)", "function liquidityManager() view returns (address)",
  "function budgetVault() view returns (address)", "function locked() view returns (uint256)",
  "function token() view returns (address)", "function proceeds() view returns (address)",
  "function binder() view returns (address)", "function lpRecipient() view returns (address)",
  "function pendingUsdc() view returns (uint256)", "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)"
]);
function mock({ pending = 0n, disagree = false, age = 0 } = {}) {
  const methods = [];
  const fetchImpl = async (url, init) => {
    const request = JSON.parse(init.body);
    methods.push(request.method);
    let result;
    if (request.method === "eth_chainId") result = "0x2105";
    else if (request.method === "eth_getBlockByNumber") result = { number: "0x10", hash: "0x" + "a".repeat(64),
      timestamp: "0x" + (Math.floor(Date.now() / 1000) - age).toString(16) };
    else if (request.method === "eth_getCode") result = code;
    else if (request.method === "eth_call") {
      const { to, data } = request.params[0];
      const { functionName: name, args } = decodeFunctionData({ abi, data });
      const byRole = Object.fromEntries(Object.entries(addresses).map(([r, a]) => [a.toLowerCase(), r]));
      const role = byRole[to.toLowerCase()];
      const values = { operator, launched: true, totalSupply: 42_000_000_000_000n * 10n**18n,
        paused: true, ajop: addresses.token, treasury: addresses.proceeds, sale: addresses.sale,
        liquidityManager: addresses.liquidity, budgetVault: addresses.budget, locked: 100n,
        token: addresses.token, proceeds: addresses.proceeds, binder: addresses.factory,
        lpRecipient, decimals: 6, pendingUsdc: disagree && String(url).includes("second") ? 1n : pending,
        balanceOf: args?.[0]?.toLowerCase() === addresses.proceeds ? 100n : pending };
      assert.ok(name in values, role);
      result = encodeFunctionResult({ abi, functionName: name, result: values[name] });
    } else throw Error("unexpected method");
    return Response.json({ jsonrpc: "2.0", result });
  };
  return { fetchImpl, methods };
}
const urls = ["https://first.example", "https://second.example"];
test("checks finalized links, hashes and balances using only read RPCs", async () => {
  const { fetchImpl, methods } = mock();
  const result = await monitorAjop(config, urls, fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(result.finalizedBlock, "16");
  assert.ok(methods.every(m => ["eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_call"].includes(m)));
});
test("alerts on queued liquidity and changed bytecode", async () => {
  const bad = structuredClone(config);
  bad.codeHashes.factory = "0x" + "f".repeat(64);
  const result = await monitorAjop(bad, urls, mock({ pending: 5n }).fetchImpl);
  assert.equal(result.ok, false);
  assert.ok(result.alerts.includes("liquidity_pending"));
  assert.ok(result.alerts.includes("code_hash_factory"));
});
test("rejects provider disagreement and duplicate origins", async () => {
  await assert.rejects(monitorAjop(config, urls, mock({ disagree: true }).fetchImpl), /rpc_state_disagreement/);
  await assert.rejects(monitorAjop(config, [urls[0], urls[0]], mock().fetchImpl), /two_https_origins/);
});
test("rejects stale finalized state", async () => {
  await assert.rejects(monitorAjop(config, urls, mock({ age: 3601 }).fetchImpl), /finalized_block_stale/);
});
