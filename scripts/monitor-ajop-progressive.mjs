import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, getAddress, isAddress, keccak256, parseAbi, toEventSelector } from "viem";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ROUTER = "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24";
const ROLES = ["coordinator", "tokenDeployer", "token", "teamVault", "sale", "proceeds", "liquidity", "budget"];
const MAX = 42_000_000_000_000n * 10n ** 18n;
const RATE = 100n;
const TRANSFER_ABI = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
const TRANSFER_TOPIC = toEventSelector("Transfer(address,address,uint256)");
const ABI = parseAbi([
  "function operator() view returns (address)", "function tokenDeployer() view returns (address)",
  "function coordinator() view returns (address)", "function token() view returns (address)",
  "function sale() view returns (address)", "function liquidity() view returns (address)",
  "function budget() view returns (address)", "function proceeds() view returns (address)",
  "function binder() view returns (address)", "function teamVault() view returns (address)",
  "function beneficiary() view returns (address)", "function allocation() view returns (uint256)",
  "function finalSupply() view returns (uint256)", "function released() view returns (bool)",
  "function owner() view returns (address)", "function paused() view returns (bool)",
  "function ajopPerUsdc() view returns (uint256)", "function totalUsdcReceived() view returns (uint256)",
  "function liquidityManager() view returns (address)", "function budgetVault() view returns (address)",
  "function lpRecipient() view returns (address)", "function pendingUsdc() view returns (uint256)",
  "function locked() view returns (uint256)", "function ajop() view returns (address)",
  "function votingDuration() view returns (uint64)", "function executionDelay() view returns (uint64)",
  "function quorumBps() view returns (uint16)", "function totalSupply() view returns (uint256)",
  "function totalDaoUsdcReceived() view returns (uint256)",
  "function MAX_SUPPLY() view returns (uint256)", "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)"
]);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
function address(v) {
  if (typeof v !== "string" || !isAddress(v) || /^0x0{40}$/i.test(v)) throw Error("invalid_address");
  return getAddress(v);
}
function quantity(v) {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw Error("invalid_rpc_quantity");
  return BigInt(v);
}

// The candidate mints matching inventory on purchase. Existing inventory must
// cover the queue, while future purchases consume the remaining supply cap.
// This does not prove that an AMM will accept the amounts.
export function assessLiquidityCoverage({ inventoryAjop, pendingUsdc, remainingAjop, plan }) {
  const unit = RATE * 10n ** 12n;
  const inventory = BigInt(inventoryAjop), pending = BigInt(pendingUsdc), remaining = BigInt(remainingAjop);
  if ([inventory, pending, remaining].some(n => n < 0n)) throw Error("invalid_liquidity_state");
  const reserved = pending * unit;
  const saleCapacity = (remaining / (unit * 5n)) * 4n;
  let planned = null;
  if (plan !== undefined) {
    const raw = plan?.maxAdditionalGrossUsdcAtomic;
    if (typeof raw !== "string" || !/^[1-9][0-9]*$/.test(raw) || BigInt(raw) % 4n !== 0n) throw Error("invalid_liquidity_plan");
    planned = BigInt(raw);
  }
  return { planDeclared: planned !== null, maxAdditionalGrossUsdcAtomic: saleCapacity.toString(),
    plannedGrossUsdcAtomic: planned?.toString() ?? null, requiredAjopAtomic: reserved.toString(),
    inventorySufficient: inventory >= reserved,
    saleCapacitySufficient: planned === null ? null : planned <= saleCapacity };
}

// Read-only. Expected hashes must be obtained from independently verified deployed artifacts.
export async function monitorProgressiveAjop(config, urls, fetchImpl = fetch, now = Date.now) {
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(v => {
    try { const u = new URL(v); return u.protocol !== "https:" || !!(u.username || u.password || u.hash); }
    catch { return true; }
  }) || new Set(urls.map(v => new URL(v).origin)).size !== 2) throw Error("two_https_origins_required");
  const a = Object.fromEntries(ROLES.map(r => [r, address(config.addresses?.[r])]));
  if (new Set(Object.values(a).map(v => v.toLowerCase())).size !== ROLES.length) throw Error("duplicate_contract_address");
  const expected = Object.fromEntries(["operator", "operatorRecipient", "teamBeneficiary", "lpRecipient", "saleOwner"]
    .map(r => [r, address(config.roles?.[r])]));
  const hashes = [...ROLES, "usdc", "router"].map(r => config.codeHashes?.[r]);
  const g = config.governance;
  if (hashes.some(h => !/^0x[0-9a-f]{64}$/i.test(h ?? "")) ||
      !/^0x[0-9a-f]{64}$/i.test(config.launchTransactionHash ?? "") || typeof config.expectPaused !== "boolean" ||
      !Number.isSafeInteger(config.maxFinalizedAgeSeconds) || config.maxFinalizedAgeSeconds <= 0 ||
      !g || !Number.isSafeInteger(g.votingSeconds) || !Number.isSafeInteger(g.executionDelaySeconds) ||
      g.votingSeconds <= 0 || g.executionDelaySeconds <= 0 || g.votingSeconds + g.executionDelaySeconds + 30 * 86400 >= 365 * 86400 ||
      !Number.isSafeInteger(g.quorumBps) || g.quorumBps < 0 || g.quorumBps > 10000) throw Error("invalid_expected_configuration");
  const allowed = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_call", "eth_getTransactionReceipt"]);
  let id = 0;
  async function rpc(url, method, params) {
    if (!allowed.has(method)) throw Error("rpc_method_denied");
    try {
      const requestId = ++id;
      const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }), redirect: "error", cache: "no-store",
        signal: AbortSignal.timeout(15000) });
      const body = await response.json();
      if (!response.ok || body.id !== requestId || body.error || !Object.hasOwn(body, "result")) throw Error();
      return body.result;
    } catch (cause) { throw Error("rpc_failed_" + method, { cause }); }
  }
  const heads = await Promise.all(urls.map(async url => {
    const [chain, head] = await Promise.all([rpc(url, "eth_chainId", []), rpc(url, "eth_getBlockByNumber", ["finalized", false])]);
    if (quantity(chain) !== 8453n || !head) throw Error("base_finality_required");
    return quantity(head.number);
  }));
  const height = heads[0] < heads[1] ? heads[0] : heads[1];
  const block = "0x" + height.toString(16);
  async function inspect(url) {
    const header = await rpc(url, "eth_getBlockByNumber", [block, false]);
    if (!/^0x[0-9a-f]{64}$/i.test(header?.hash ?? "") || quantity(header.number) !== height) throw Error("invalid_finalized_block");
    const age = BigInt(Math.floor(now() / 1000)) - quantity(header.timestamp);
    if (age < -60n || age > BigInt(config.maxFinalizedAgeSeconds)) throw Error("finalized_block_stale");
    const receipt = await rpc(url, "eth_getTransactionReceipt", [config.launchTransactionHash]);
    if (!receipt || !same(receipt.transactionHash, config.launchTransactionHash) || receipt.status !== "0x1" ||
        quantity(receipt.blockNumber) > height || !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash ?? "") ||
        !Array.isArray(receipt.logs)) throw Error("invalid_or_unfinalized_launch_receipt");
    const launchBlock = await rpc(url, "eth_getBlockByNumber", [receipt.blockNumber, false]);
    if (!same(launchBlock?.hash, receipt.blockHash)) throw Error("launch_block_mismatch");
    const mints = [];
    for (const log of receipt.logs) {
      if (!same(log.address, a.token) || !same(log.topics?.[0], TRANSFER_TOPIC)) continue;
      let event;
      try { event = decodeEventLog({ abi: TRANSFER_ABI, data: log.data, topics: log.topics, strict: true }); }
      catch { throw Error("invalid_launch_transfer"); }
      if (same(event.args.from, "0x" + "0".repeat(40))) mints.push({ to: event.args.to, value: event.args.value.toString() });
    }
    const codeHashes = {};
    for (const [role, target] of Object.entries({ ...a, usdc: USDC, router: ROUTER })) {
      const code = await rpc(url, "eth_getCode", [target, block]);
      if (typeof code !== "string" || !/^0x(?:[0-9a-f]{2})+$/i.test(code)) throw Error("missing_code_" + role);
      codeHashes[role] = keccak256(code);
    }
    async function read(to, name, args = []) {
      const data = encodeFunctionData({ abi: ABI, functionName: name, args });
      const result = await rpc(url, "eth_call", [{ to, data }, block]);
      try {
        const value = decodeFunctionResult({ abi: ABI, functionName: name, data: result });
        return typeof value === "bigint" ? value.toString() : value;
      } catch { throw Error("invalid_read_" + name); }
    }
    const fields = [
      ["operator", a.coordinator, "operator"], ["deployer", a.coordinator, "tokenDeployer"],
      ["deployerCoordinator", a.tokenDeployer, "coordinator"], ["coordinatorToken", a.coordinator, "token"],
      ["coordinatorSale", a.coordinator, "sale"], ["coordinatorLiquidity", a.coordinator, "liquidity"],
      ["coordinatorBudget", a.coordinator, "budget"], ["coordinatorProceeds", a.coordinator, "proceeds"],
      ["tokenBinder", a.token, "binder"], ["tokenSale", a.token, "sale"], ["teamVault", a.token, "teamVault"],
      ["supply", a.token, "totalSupply"], ["maxSupply", a.token, "MAX_SUPPLY"],
      ["teamToken", a.teamVault, "token"], ["teamBeneficiary", a.teamVault, "beneficiary"],
      ["teamAllocation", a.teamVault, "allocation"], ["teamFinalSupply", a.teamVault, "finalSupply"],
      ["teamReleased", a.teamVault, "released"], ["teamBalance", a.token, "balanceOf", [a.teamVault]],
      ["saleToken", a.sale, "token"], ["saleProceeds", a.sale, "proceeds"], ["saleOwner", a.sale, "owner"],
      ["saleLiquidity", a.sale, "liquidityManager"],
      ["paused", a.sale, "paused"], ["saleRate", a.sale, "ajopPerUsdc"], ["received", a.sale, "totalUsdcReceived"],
      ["daoReceived", a.sale, "totalDaoUsdcReceived"],
      ["proceedsBinder", a.proceeds, "binder"], ["proceedsSale", a.proceeds, "sale"],
      ["proceedsLiquidity", a.proceeds, "liquidityManager"], ["proceedsBudget", a.proceeds, "budgetVault"],
      ["locked", a.proceeds, "locked"], ["treasuryBalance", USDC, "balanceOf", [a.proceeds]],
      ["liquidityBinder", a.liquidity, "binder"], ["liquidityToken", a.liquidity, "token"],
      ["liquidityProceeds", a.liquidity, "proceeds"], ["lpRecipient", a.liquidity, "lpRecipient"],
      ["pending", a.liquidity, "pendingUsdc"], ["liquidityBalance", USDC, "balanceOf", [a.liquidity]],
      ["liquidityAjop", a.token, "balanceOf", [a.liquidity]], ["budgetToken", a.budget, "ajop"],
      ["budgetSale", a.budget, "sale"],
      ["budgetRate", a.budget, "ajopPerUsdc"], ["votingDuration", a.budget, "votingDuration"],
      ["executionDelay", a.budget, "executionDelay"], ["quorumBps", a.budget, "quorumBps"],
      ["budgetBalance", USDC, "balanceOf", [a.budget]], ["usdcDecimals", USDC, "decimals"]
    ];
    const values = {};
    // Limit concurrency to avoid overwhelming public RPC endpoints.
    for (let i = 0; i < fields.length; i += 6) {
      await Promise.all(fields.slice(i, i + 6).map(async ([key, to, name, args]) => { values[key] = await read(to, name, args); }));
    }
    return { blockHash: header.hash.toLowerCase(), codeHashes, mints, values: Object.fromEntries(Object.entries(values).sort()) };
  }
  const [first, second] = await Promise.all(urls.map(inspect));
  if (JSON.stringify(first) !== JSON.stringify(second)) throw Error("rpc_state_disagreement");
  const v = first.values, alerts = [];
  for (const r of [...ROLES, "usdc", "router"]) if (!same(first.codeHashes[r], config.codeHashes[r])) alerts.push("code_hash_" + r);
  const links = { operator: expected.operator, deployer: a.tokenDeployer, deployerCoordinator: a.coordinator,
    coordinatorToken: a.token, coordinatorSale: a.sale, coordinatorLiquidity: a.liquidity, coordinatorBudget: a.budget,
    coordinatorProceeds: a.proceeds, tokenBinder: a.coordinator, tokenSale: a.sale, teamVault: a.teamVault,
    teamToken: a.token, teamBeneficiary: expected.teamBeneficiary, saleToken: a.token, saleProceeds: a.proceeds,
    saleOwner: expected.saleOwner, proceedsBinder: a.coordinator, proceedsSale: a.sale, proceedsLiquidity: a.liquidity,
    proceedsBudget: a.budget, saleLiquidity: a.liquidity, liquidityBinder: a.coordinator, liquidityToken: a.token, liquidityProceeds: a.proceeds,
    lpRecipient: expected.lpRecipient, budgetToken: a.token, budgetSale: a.sale };
  for (const [key, value] of Object.entries(links)) if (!same(v[key], value)) alerts.push("role_" + key);
  if (first.mints.length !== 2 || !same(first.mints[0]?.to, expected.operatorRecipient) ||
      !same(first.mints[1]?.to, a.teamVault) || first.mints.some(m => BigInt(m.value) !== MAX / 20n)) alerts.push("initial_mint_recipients");
  const supply = BigInt(v.supply), received = BigInt(v.received), dao = BigInt(v.daoReceived);
  const direct = received - dao;
  if (BigInt(v.maxSupply) !== MAX || supply < MAX / 10n || supply > MAX ||
      dao > received || supply !== MAX / 10n + direct * RATE * 10n ** 12n * 5n / 4n + dao * RATE * 10n ** 12n) alerts.push("supply_accounting");
  if (BigInt(v.teamAllocation) !== MAX / 20n || BigInt(v.teamFinalSupply) !== MAX ||
      (!v.teamReleased && BigInt(v.teamBalance) < MAX / 20n) || (v.teamReleased && supply !== MAX)) alerts.push("team_vault");
  if (v.paused !== config.expectPaused || BigInt(v.saleRate) !== RATE || BigInt(v.budgetRate) !== RATE ||
      BigInt(v.votingDuration) !== BigInt(g.votingSeconds) || BigInt(v.executionDelay) !== BigInt(g.executionDelaySeconds) ||
      Number(v.quorumBps) !== g.quorumBps || Number(v.usdcDecimals) !== 6) alerts.push("configuration");
  if (direct < 0n || direct % 4n !== 0n || BigInt(v.locked) !== direct / 2n + dao) alerts.push("treasury_accounting");
  if (BigInt(v.treasuryBalance) < BigInt(v.locked)) alerts.push("treasury_shortfall");
  if (BigInt(v.liquidityBalance) < BigInt(v.pending)) alerts.push("liquidity_shortfall");
  if (BigInt(v.liquidityAjop) < BigInt(v.pending) * RATE * 10n ** 12n) alerts.push("liquidity_inventory_shortfall");
  if (BigInt(v.pending) > 0n) alerts.push("liquidity_pending");
  const liquidityCoverage = assessLiquidityCoverage({ inventoryAjop: v.liquidityAjop, pendingUsdc: v.pending,
    remainingAjop: supply <= MAX ? MAX - supply : 0n, plan: config.liquidityPlan });
  if (liquidityCoverage.inventorySufficient === false) alerts.push("liquidity_plan_inventory_shortfall");
  if (liquidityCoverage.saleCapacitySufficient === false) alerts.push("liquidity_plan_exceeds_sale");
  return { timestamp: new Date(now()).toISOString(), chainId: 8453, finalizedBlock: height.toString(), blockHash: first.blockHash,
    ok: alerts.length === 0, alerts, liquidityCoverage, values: v, signed: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const config = JSON.parse((await readFile(process.argv[2], "utf8")).replace(/^\uFEFF/, ""));
    const result = await monitorProgressiveAjop(config, [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL]);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error.message, signed: false, broadcast: false }));
    process.exitCode = 2;
  }
}
