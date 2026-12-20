import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeFunctionResult, keccak256, parseAbi, toEventSelector } from "viem";
import { assessLiquidityCoverage, monitorProgressiveAjop } from "./monitor-ajop-progressive.mjs";

const roles = ["coordinator", "tokenDeployer", "token", "teamVault", "sale", "proceeds", "liquidity", "budget"];
const addresses = Object.fromEntries(roles.map((r, i) => [r, "0x" + String(i + 1).repeat(40)]));
const rolesExpected = Object.fromEntries(["operator", "operatorRecipient", "teamBeneficiary", "lpRecipient", "saleOwner"]
  .map((r, i) => [r, "0x" + ["9", "a", "b", "c", "d"][i].repeat(40)]));
const code = "0x6000", hash = keccak256(code), max = 42_000_000_000_000n * 10n ** 18n;
const config = { addresses, roles: rolesExpected, governance: { votingSeconds: 604800, executionDelaySeconds: 172800, quorumBps: 100 },
  codeHashes: Object.fromEntries([...roles, "usdc", "router"].map(r => [r, hash])), launchTransactionHash: "0x" + "f".repeat(64),
  expectPaused: true, maxFinalizedAgeSeconds: 3600 };
const abi = parseAbi([
  "function operator() view returns (address)", "function tokenDeployer() view returns (address)",
  "function coordinator() view returns (address)", "function token() view returns (address)",
  "function sale() view returns (address)", "function liquidity() view returns (address)",
  "function budget() view returns (address)", "function proceeds() view returns (address)",
  "function binder() view returns (address)", "function teamVault() view returns (address)",
  "function beneficiary() view returns (address)", "function allocation() view returns (uint256)",
  "function finalSupply() view returns (uint256)", "function released() view returns (bool)",
  "function owner() view returns (address)", "function paused() view returns (bool)",
  "function ajopPerUsdc() view returns (uint256)", "function totalUsdcReceived() view returns (uint256)",
  "function totalDaoUsdcReceived() view returns (uint256)",
  "function liquidityManager() view returns (address)", "function budgetVault() view returns (address)",
  "function lpRecipient() view returns (address)", "function pendingUsdc() view returns (uint256)",
  "function locked() view returns (uint256)", "function ajop() view returns (address)",
  "function votingDuration() view returns (uint64)", "function executionDelay() view returns (uint64)",
  "function quorumBps() view returns (uint16)", "function totalSupply() view returns (uint256)",
  "function MAX_SUPPLY() view returns (uint256)", "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)"
]);
const urls = ["https://first.example", "https://second.example"];
function mock({ disagree = false, pending = 0n, age = 0, wrongOwner = false, wrongSupply = false } = {}) {
  const methods = [];
  const fetchImpl = async (url, init) => {
    const req = JSON.parse(init.body); methods.push(req.method);
    let result;
    if (req.method === "eth_chainId") result = "0x2105";
    else if (req.method === "eth_getBlockByNumber") result = { number: "0x10", hash: "0x" + "a".repeat(64),
      timestamp: "0x" + (Math.floor(Date.now() / 1000) - age).toString(16) };
    else if (req.method === "eth_getCode") result = code;
    else if (req.method === "eth_getTransactionReceipt") {
      const topic = a => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
      result = { transactionHash: config.launchTransactionHash, status: "0x1", blockNumber: "0x10", blockHash: "0x" + "a".repeat(64),
        logs: [rolesExpected.operatorRecipient, addresses.teamVault].map(to => ({ address: addresses.token,
          topics: [toEventSelector("Transfer(address,address,uint256)"), topic("0x" + "0".repeat(40)), topic(to)],
          data: "0x" + (max / 20n).toString(16).padStart(64, "0") })) };
    }
    else if (req.method === "eth_call") {
      const { to, data } = req.params[0];
      const { functionName: name, args } = decodeFunctionData({ abi, data });
      const role = Object.keys(addresses).find(r => addresses[r] === to.toLowerCase());
      const a = addresses, e = rolesExpected;
      const values = { operator: e.operator, tokenDeployer: a.tokenDeployer, coordinator: a.coordinator,
        token: a.token, sale: a.sale, liquidity: a.liquidity, budget: a.budget, proceeds: a.proceeds,
        binder: a.coordinator, teamVault: a.teamVault, beneficiary: e.teamBeneficiary, allocation: max / 20n,
        finalSupply: max, released: false, owner: wrongOwner ? e.operator : e.saleOwner, paused: true,
        ajopPerUsdc: 100n, totalUsdcReceived: 0n, totalDaoUsdcReceived: 0n, liquidityManager: a.liquidity, budgetVault: a.budget,
        lpRecipient: e.lpRecipient, pendingUsdc: pending, locked: 0n, ajop: a.token,
        votingDuration: 604800n, executionDelay: 172800n, quorumBps: 100,
        totalSupply: wrongSupply || (disagree && url === urls[1]) ? 1n : max / 10n, MAX_SUPPLY: max,
        balanceOf: role === "token" && args?.[0] === a.teamVault ? max / 20n : 0n, decimals: 6 };
      if (name === "token" && role === "teamVault") result = encodeFunctionResult({ abi, functionName: name, result: a.token });
      else result = encodeFunctionResult({ abi, functionName: name, result: values[name] });
    } else throw Error("unexpected_method");
    return Response.json({ jsonrpc: "2.0", id: req.id, result });
  };
  return { fetchImpl, methods };
}

test("checks progressive links and accounting using only finalized reads", async () => {
  const { fetchImpl, methods } = mock();
  const result = await monitorProgressiveAjop(config, urls, fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(result.finalizedBlock, "16");
  assert.ok(methods.every(m => ["eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_call", "eth_getTransactionReceipt"].includes(m)));
});
test("alerts on changed code, ownership, queued liquidity and inconsistent supply", async () => {
  const bad = structuredClone(config); bad.codeHashes.token = "0x" + "f".repeat(64);
  const result = await monitorProgressiveAjop(bad, urls, mock({ pending: 4n, wrongOwner: true, wrongSupply: true }).fetchImpl);
  for (const alert of ["code_hash_token", "role_saleOwner", "liquidity_pending", "liquidity_shortfall", "supply_accounting"]) {
    assert.ok(result.alerts.includes(alert), alert);
  }
  assert.equal(result.ok, false);
});
test("checks the original unlocked mint recipient even after token transfers", async () => {
  const bad = structuredClone(config); bad.roles.operatorRecipient = rolesExpected.operator;
  const result = await monitorProgressiveAjop(bad, urls, mock().fetchImpl);
  assert.ok(result.alerts.includes("initial_mint_recipients"));
});
test("rejects inconsistent providers, stale finality and incomplete configuration", async () => {
  await assert.rejects(monitorProgressiveAjop(config, urls, mock({ disagree: true }).fetchImpl), /rpc_state_disagreement/);
  await assert.rejects(monitorProgressiveAjop(config, urls, mock({ age: 3601 }).fetchImpl), /finalized_block_stale/);
  await assert.rejects(monitorProgressiveAjop(config, [urls[0], urls[0]], mock().fetchImpl), /two_https_origins/);
  const bad = structuredClone(config); delete bad.roles.teamBeneficiary;
  await assert.rejects(monitorProgressiveAjop(bad, urls, mock().fetchImpl), /invalid_address/);
  bad.roles.teamBeneficiary = "0x556cA364EA9512fca9E501349630EfF15f16B9a8";
  await assert.rejects(monitorProgressiveAjop(bad, urls, mock().fetchImpl), /invalid_address/);
});

test("measures queued inventory and future mint capacity separately", () => {
  const unit = 100n * 10n ** 12n;
  const state = { inventoryAjop: 5_000_000n * unit, pendingUsdc: 5_000_000n, remainingAjop: 100_000_000n * unit };
  const unknown = assessLiquidityCoverage(state);
  assert.equal(unknown.inventorySufficient, true);
  assert.equal(unknown.saleCapacitySufficient, null);
  assert.equal(unknown.maxAdditionalGrossUsdcAtomic, "80000000");
  const covered = assessLiquidityCoverage({ ...state, plan: { maxAdditionalGrossUsdcAtomic: "80000000" } });
  assert.equal(covered.inventorySufficient, true);
  assert.equal(covered.saleCapacitySufficient, true);
  assert.equal(covered.requiredAjopAtomic, (5_000_000n * unit).toString());
  const short = assessLiquidityCoverage({ ...state, inventoryAjop: state.inventoryAjop - 1n, plan: { maxAdditionalGrossUsdcAtomic: "80000000" } });
  assert.equal(short.inventorySufficient, false);
  const exceeds = assessLiquidityCoverage({ ...state, plan: { maxAdditionalGrossUsdcAtomic: "80000004" } });
  assert.equal(exceeds.saleCapacitySufficient, false);
  for (const value of ["0", "1", "1.5", "-4", 4, undefined]) {
    assert.throws(() => assessLiquidityCoverage({ ...state, plan: { maxAdditionalGrossUsdcAtomic: value } }), /invalid_liquidity_plan/);
  }
});

test("alerts when a declared sales plan exceeds remaining mint capacity", async () => {
  const planned = structuredClone(config);
  planned.liquidityPlan = { maxAdditionalGrossUsdcAtomic: "302400000000000004" };
  const result = await monitorProgressiveAjop(planned, urls, mock().fetchImpl);
  assert.equal(result.liquidityCoverage.saleCapacitySufficient, false);
  assert.ok(result.alerts.includes("liquidity_plan_exceeds_sale"));
  assert.equal(result.ok, false);
});
