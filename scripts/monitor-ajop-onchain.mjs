import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decodeFunctionResult, encodeFunctionData, getAddress, keccak256, parseAbi } from "viem";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ROUTER = "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24";
const ROLES = ["factory", "token", "sale", "proceeds", "liquidity", "budget"];
const ABI = parseAbi([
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
function address(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{40}$/i.test(value) || /^0x0{40}$/i.test(value)) throw Error("invalid_address");
  return getAddress(value);
}
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const hexQuantity = v => {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw Error("invalid_rpc_quantity");
  return BigInt(v);
};

// Read-only checks at a common finalized block. No signer is imported.
export async function monitorAjop(config, urls, fetchImpl = fetch) {
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(value => {
    try { const u = new URL(value); return u.protocol !== "https:" || u.username || u.password || u.hash; }
    catch { return true; }
  }) || new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("two_https_origins_required");
  const a = Object.fromEntries(ROLES.map(role => [role, address(config.addresses?.[role])]));
  if (new Set(Object.values(a).map(x => x.toLowerCase())).size !== ROLES.length) throw Error("duplicate_contract_address");
  const operator = address(config.operator), lpRecipient = address(config.lpRecipient);
  const hashPattern = /^0x[0-9a-f]{64}$/i;
  if (typeof config.expectPaused !== "boolean" || !Number.isSafeInteger(config.maxFinalizedAgeSeconds) ||
      config.maxFinalizedAgeSeconds <= 0 || ROLES.some(role => !hashPattern.test(config.codeHashes?.[role] ?? "")) ||
      ["usdc", "router"].some(role => !hashPattern.test(config.dependencyHashes?.[role] ?? ""))) {
    throw Error("expected_hashes_and_pause_required");
  }
  const allowed = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_call"]);
  let id = 0;
  async function rpc(url, method, params) {
    if (!allowed.has(method)) throw Error("rpc_method_denied");
    try {
      const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), redirect: "error",
        cache: "no-store", signal: AbortSignal.timeout(15000) });
      const body = await response.json();
      if (!response.ok || body.error || !Object.hasOwn(body, "result")) throw Error();
      return body.result;
    } catch { throw Error("rpc_failed_" + method); }
  }
  const heads = await Promise.all(urls.map(async url => {
    const [chain, head] = await Promise.all([rpc(url, "eth_chainId", []), rpc(url, "eth_getBlockByNumber", ["finalized", false])]);
    if (hexQuantity(chain) !== 8453n || !head) throw Error("base_finality_required");
    return hexQuantity(head.number);
  }));
  const height = heads[0] < heads[1] ? heads[0] : heads[1];
  const block = "0x" + height.toString(16);
  async function inspect(url) {
    const header = await rpc(url, "eth_getBlockByNumber", [block, false]);
    if (!/^0x[0-9a-f]{64}$/i.test(header?.hash ?? "") || hexQuantity(header.number) !== height) throw Error("invalid_finalized_block");
    const age = BigInt(Math.floor(Date.now() / 1000)) - hexQuantity(header.timestamp);
    if (age < -60n || age > BigInt(config.maxFinalizedAgeSeconds)) throw Error("finalized_block_stale");
    const codeHashes = {};
    for (const [role, target] of Object.entries({ ...a, usdc: USDC, router: ROUTER })) {
      const code = await rpc(url, "eth_getCode", [target, block]);
      if (typeof code !== "string" || !/^0x(?:[0-9a-f]{2})+$/i.test(code)) throw Error("missing_code_" + role);
      codeHashes[role] = keccak256(code);
    }
    async function read(to, name, args = []) {
      const data = encodeFunctionData({ abi: ABI, functionName: name, args });
      const result = await rpc(url, "eth_call", [{ to, data }, block]);
      try { return decodeFunctionResult({ abi: ABI, functionName: name, data: result }); }
      catch { throw Error("invalid_read_" + name); }
    }
    const fields = [
      ["operator", a.factory, "operator"], ["launched", a.factory, "launched"],
      ["supply", a.token, "totalSupply"], ["paused", a.sale, "paused"],
      ["saleToken", a.sale, "ajop"], ["saleTreasury", a.sale, "treasury"],
      ["proceedsSale", a.proceeds, "sale"], ["proceedsLiquidity", a.proceeds, "liquidityManager"],
      ["proceedsBudget", a.proceeds, "budgetVault"], ["locked", a.proceeds, "locked"],
      ["liquidityToken", a.liquidity, "token"], ["liquidityProceeds", a.liquidity, "proceeds"],
      ["liquidityBinder", a.liquidity, "binder"], ["lpRecipient", a.liquidity, "lpRecipient"],
      ["pending", a.liquidity, "pendingUsdc"], ["budgetToken", a.budget, "token"],
      ["budgetBinder", a.budget, "binder"], ["treasuryBalance", USDC, "balanceOf", [a.proceeds]],
      ["liquidityBalance", USDC, "balanceOf", [a.liquidity]], ["budgetBalance", USDC, "balanceOf", [a.budget]],
      ["usdcDecimals", USDC, "decimals"]
    ];
    const values = {};
    for (const [key, to, name, args] of fields) {
      const value = await read(to, name, args);
      values[key] = typeof value === "bigint" ? value.toString() : value;
    }
    return { blockHash: header.hash.toLowerCase(), codeHashes, values };
  }
  const [first, second] = await Promise.all(urls.map(inspect));
  if (JSON.stringify(first) !== JSON.stringify(second)) throw Error("rpc_state_disagreement");
  const v = first.values, alerts = [];
  for (const role of ROLES) if (!same(first.codeHashes[role], config.codeHashes[role])) alerts.push("code_hash_" + role);
  for (const role of ["usdc", "router"]) {
    if (!same(first.codeHashes[role], config.dependencyHashes[role])) alerts.push("code_hash_" + role);
  }
  if (v.usdcDecimals !== 6) alerts.push("usdc_decimals");
  const links = { operator, saleToken: a.token, saleTreasury: a.proceeds, proceedsSale: a.sale,
    proceedsLiquidity: a.liquidity, proceedsBudget: a.budget, liquidityToken: a.token,
    liquidityProceeds: a.proceeds, liquidityBinder: a.factory, lpRecipient,
    budgetToken: a.token, budgetBinder: a.factory };
  for (const [key, expected] of Object.entries(links)) if (!same(v[key], expected)) alerts.push("role_" + key);
  if (!v.launched || v.paused !== config.expectPaused || BigInt(v.supply) !== 42_000_000_000_000n * 10n**18n) alerts.push("launch_state");
  if (BigInt(v.treasuryBalance) < BigInt(v.locked)) alerts.push("treasury_shortfall");
  if (BigInt(v.liquidityBalance) < BigInt(v.pending)) alerts.push("liquidity_shortfall");
  if (BigInt(v.liquidityBalance) > BigInt(v.pending)) alerts.push("unaccounted_liquidity_usdc");
  if (BigInt(v.pending) > 0n) alerts.push("liquidity_pending");
  if (BigInt(v.treasuryBalance) > BigInt(v.locked)) alerts.push("unaccounted_treasury_usdc");
  return { timestamp: new Date().toISOString(), chainId: 8453, finalizedBlock: height.toString(),
    blockHash: first.blockHash, ok: alerts.length === 0, alerts, values: v, signed: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const config = JSON.parse(await readFile(process.argv[2], "utf8"));
    const result = await monitorAjop(config, [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL]);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error.message, signed: false, broadcast: false }));
    process.exitCode = 2;
  }
}
