import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, getAddress, isAddress, parseAbi } from "viem";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ZERO = "0x0000000000000000000000000000000000000000";
const MAX = 42_000_000_000_000n * 10n ** 18n;
const roles = ["coordinator", "tokenDeployer", "token", "teamVault", "sale", "proceeds", "budget"];
const abi = parseAbi([
  "function operator() view returns (address)", "function coordinator() view returns (address)",
  "function tokenDeployer() view returns (address)", "function token() view returns (address)",
  "function teamVault() view returns (address)", "function sale() view returns (address)",
  "function proceeds() view returns (address)", "function budget() view returns (address)",
  "function teamRecipient() view returns (address)", "function budgetVault() view returns (address)",
  "function beneficiary() view returns (address)", "function owner() view returns (address)",
  "function allocation() view returns (uint256)", "function finalSupply() view returns (uint256)",
  "function paused() view returns (bool)", "function ajopPerUsdc() view returns (uint256)",
  "function votingDuration() view returns (uint64)", "function executionDelay() view returns (uint64)",
  "function quorumBps() view returns (uint16)", "function ajop() view returns (address)",
  "function locked() view returns (uint256)", "function totalSupply() view returns (uint256)",
  "function MAX_SUPPLY() view returns (uint256)", "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "event Purchased(address indexed buyer, uint256 usdcAmount, uint256 ajopAmount)",
  "event Allocated(uint256 received, uint256 permanentlyLocked, uint256 team, uint256 budget)",
  "event Launched(address indexed token, address indexed sale, address budget, address proceeds)",
  "event Transfer(address indexed from, address indexed to, uint256 value)"
]);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const hex = n => "0x" + BigInt(n).toString(16);
const fail = message => { throw Error(message); };
const hashPattern = /^0x[0-9a-fA-F]{64}$/;
function address(value) {
  if (typeof value !== "string" || !isAddress(value) || same(value, ZERO)) fail("invalid_address");
  return getAddress(value);
}
export function validateConfig(c) {
  if (!c || c.chainId !== 8453 || !/^(0|[1-9][0-9]*)$/.test(String(c.startBlock))) fail("invalid_chain_or_start");
  for (const role of roles) {
    address(c.addresses?.[role]);
    if (!hashPattern.test(c.codeHashes?.[role] ?? "")) fail("missing_code_hash_" + role);
  }
  if (new Set(roles.map(r => c.addresses[r].toLowerCase())).size !== roles.length) fail("duplicate_contract");
  if (!hashPattern.test(c.launchTransactionHash ?? "")) fail("missing_launch_hash");
  for (const key of ["operator", "operatorRecipient", "teamBeneficiary", "teamRecipient", "saleOwner"]) address(c.roles?.[key]);
  if (c.governance?.votingSeconds !== 604800 || c.governance?.executionDelaySeconds !== 172800 ||
      c.governance?.quorumBps !== 100) fail("unexpected_governance");
  if (!Number.isSafeInteger(c.maxBlocksPerPoll) || c.maxBlocksPerPoll < 1 || c.maxBlocksPerPoll > 1000) fail("invalid_range");
  return c;
}
function rpcClient(url, fetchImpl) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.username || u.password || u.hash) fail("https_rpc_required");
  let id = 0, nextAt = 0, tail = Promise.resolve();
  const allowed = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_call", "eth_getLogs", "eth_getTransactionReceipt"]);
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const request = async (method, params) => {
    if (!allowed.has(method)) fail("rpc_method_denied");
    const requestId = ++id;
    for (let attempt = 0; attempt < 6; attempt++) {
      await delay(Math.max(0, nextAt - Date.now()));
      try {
        const response = await fetchImpl(url, { method: "POST", redirect: "error", cache: "no-store",
          headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15000),
          body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }) });
        nextAt = Date.now() + 350;
        const body = response.status === 429 ? null : await response.json();
        const limited = response.status === 429 || /rate limit|request limit|too many requests/i.test(body?.error?.message ?? "");
        if (limited) {
          nextAt = Date.now() + Math.min(1000 * 2 ** attempt, 8000);
          continue;
        }
        if (!response.ok || body.id !== requestId || body.error || !Object.hasOwn(body, "result")) fail("rpc_error");
        return body.result;
      } catch { fail("rpc_failed_" + method); }
    }
    fail("rpc_rate_limited");
  };
  return (method, params = []) => {
    const result = tail.then(() => request(method, params));
    tail = result.catch(() => {});
    return result;
  };
}
const read = async (rpc, to, name, args, block) => {
  const data = encodeFunctionData({ abi, functionName: name, args: args ?? [] });
  const raw = await rpc("eth_call", [{ to, data }, block]);
  return decodeFunctionResult({ abi, functionName: name, data: raw });
};
const normalizeLog = l => [l.address, l.transactionHash, l.blockHash, l.logIndex, l.topics, l.data]
  .map(x => JSON.stringify(x).toLowerCase());
const sortedLogs = logs => JSON.stringify(logs.map(normalizeLog).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
const event = l => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics, strict: true }); } catch { return null; } };

// Validate a finalized purchase against actual transfers, not just its event.
export function reconcileReceipt(receipt, addresses, teamRecipient) {
  if (!receipt || receipt.status !== "0x1" || !hashPattern.test(receipt.transactionHash ?? "") ||
      !hashPattern.test(receipt.blockHash ?? "")) fail("invalid_receipt");
  const logs = receipt.logs ?? [];
  const purchases = logs.filter(l => same(l.address, addresses.sale)).map(event).filter(e => e?.eventName === "Purchased");
  const allocations = logs.filter(l => same(l.address, addresses.proceeds)).map(event).filter(e => e?.eventName === "Allocated");
  if (purchases.length !== 1 || allocations.length !== 1) fail("ambiguous_purchase");
  const p = purchases[0].args, a = allocations[0].args;
  if (p.usdcAmount <= 0n || p.usdcAmount % 4n || p.ajopAmount !== p.usdcAmount * 100n * 10n**12n ||
      a.received !== p.usdcAmount || a.permanentlyLocked !== p.usdcAmount / 2n ||
      a.team !== p.usdcAmount / 4n || a.budget !== p.usdcAmount / 4n) fail("allocation_mismatch");
  const transfers = logs.map(l => ({ address: l.address, decoded: event(l) }))
    .filter(x => x.decoded?.eventName === "Transfer");
  const count = (asset, from, to, amount) => transfers.filter(x => same(x.address, asset) &&
    same(x.decoded.args.from, from) && same(x.decoded.args.to, to) && x.decoded.args.value === amount).length;
  if (count(USDC, p.buyer, addresses.proceeds, p.usdcAmount) !== 1 ||
      count(USDC, addresses.proceeds, teamRecipient, a.team) !== 1 ||
      count(USDC, addresses.proceeds, addresses.budget, a.budget) !== 1 ||
      count(addresses.token, ZERO, p.buyer, p.ajopAmount) !== 1) fail("transfer_mismatch");
  return { txHash: receipt.transactionHash, blockHash: receipt.blockHash, block: BigInt(receipt.blockNumber).toString(),
    buyer: p.buyer, usdcAtomic: p.usdcAmount.toString(), ajopAtomic: p.ajopAmount.toString(),
    lockedAtomic: a.permanentlyLocked.toString(), teamAtomic: a.team.toString(), budgetAtomic: a.budget.toString() };
}

export function reconcileLaunch(receipt, c) {
  if (!receipt || receipt.status !== "0x1" || !same(receipt.transactionHash, c.launchTransactionHash) ||
      !hashPattern.test(receipt.blockHash ?? "")) fail("invalid_launch_receipt");
  const logs = receipt.logs ?? [], a = c.addresses;
  const launched = logs.filter(l => same(l.address, a.coordinator)).map(event).filter(e => e?.eventName === "Launched");
  if (launched.length !== 1 || !same(launched[0].args.token, a.token) || !same(launched[0].args.sale, a.sale) ||
      !same(launched[0].args.budget, a.budget) || !same(launched[0].args.proceeds, a.proceeds)) fail("launch_event_mismatch");
  const mints = logs.filter(l => same(l.address, a.token)).map(event)
    .filter(e => e?.eventName === "Transfer" && same(e.args.from, ZERO));
  const share = MAX / 20n;
  const has = to => mints.filter(e => same(e.args.to, to) && e.args.value === share).length === 1;
  if (mints.length !== 2 || !has(c.roles.operatorRecipient) || !has(a.teamVault)) fail("initial_mint_mismatch");
  return { txHash: receipt.transactionHash, blockHash: receipt.blockHash, block: BigInt(receipt.blockNumber).toString(),
    operatorAjopAtomic: share.toString(), lockedAjopAtomic: share.toString() };
}

export async function inspectNode(config, urls, previous, fetchImpl = fetch) {
  const c = validateConfig(config);
  if (!Array.isArray(urls) || urls.length !== 2 || new Set(urls.map(u => new URL(u).origin)).size !== 2) fail("two_rpc_origins_required");
  const rpcs = urls.map(u => rpcClient(u, fetchImpl));
  const fingerprint = createHash("sha256").update(JSON.stringify(c)).digest("hex");
  if (previous && previous.fingerprint !== fingerprint) fail("state_configuration_changed");
  const heads = await Promise.all(rpcs.map(async rpc => {
    if (BigInt(await rpc("eth_chainId")) !== 8453n) fail("wrong_chain");
    return BigInt((await rpc("eth_getBlockByNumber", ["finalized", false])).number);
  }));
  const height = heads[0] < heads[1] ? heads[0] : heads[1], block = hex(height);
  if (BigInt(c.startBlock) > height) fail("start_not_finalized");
  const a = c.addresses;
  async function inspect(rpc) {
    const header = await rpc("eth_getBlockByNumber", [block, false]);
    if (!hashPattern.test(header?.hash ?? "")) fail("invalid_block");
    for (const role of roles) {
      const code = await rpc("eth_getCode", [a[role], block]);
      const { keccak256 } = await import("viem");
      if (code === "0x" || !same(keccak256(code), c.codeHashes[role])) fail("code_mismatch_" + role);
    }
    const checks = [
      [a.coordinator, "operator", c.roles.operator], [a.coordinator, "tokenDeployer", a.tokenDeployer],
      [a.coordinator, "token", a.token], [a.coordinator, "sale", a.sale],
      [a.coordinator, "budget", a.budget], [a.coordinator, "proceeds", a.proceeds],
      [a.tokenDeployer, "coordinator", a.coordinator], [a.token, "teamVault", a.teamVault],
      [a.token, "sale", a.sale], [a.teamVault, "beneficiary", c.roles.teamBeneficiary],
      [a.teamVault, "allocation", MAX / 20n], [a.teamVault, "finalSupply", MAX],
      [a.sale, "token", a.token], [a.sale, "proceeds", a.proceeds], [a.sale, "owner", c.roles.saleOwner],
      [a.sale, "ajopPerUsdc", 100n], [a.proceeds, "sale", a.sale],
      [a.proceeds, "teamRecipient", c.roles.teamRecipient], [a.proceeds, "budgetVault", a.budget],
      [a.budget, "ajop", a.token], [a.budget, "ajopPerUsdc", 100n],
      [a.budget, "votingDuration", 604800n], [a.budget, "executionDelay", 172800n],
      [a.budget, "quorumBps", 100], [a.token, "MAX_SUPPLY", MAX], [USDC, "decimals", 6]
    ];
    for (const [target, name, expected] of checks) {
      if (!same(await read(rpc, target, name, [], block), expected)) fail("role_mismatch_" + name);
    }
    const [supply, locked, vaultBalance, budgetBalance, paused] = await Promise.all([
      read(rpc, a.token, "totalSupply", [], block), read(rpc, a.proceeds, "locked", [], block),
      read(rpc, USDC, "balanceOf", [a.proceeds], block), read(rpc, USDC, "balanceOf", [a.budget], block),
      read(rpc, a.sale, "paused", [], block)
    ]);
    if (supply > MAX || vaultBalance < locked) fail("invariant_failed");
    return { hash: header.hash, supply: supply.toString(), locked: locked.toString(),
      vaultBalance: vaultBalance.toString(), budgetBalance: budgetBalance.toString(), paused };
  }
  const observations = await Promise.all(rpcs.map(inspect));
  if (JSON.stringify(observations[0]) !== JSON.stringify(observations[1])) fail("rpc_state_disagreement");
  const launchPair = await Promise.all(rpcs.map(rpc => rpc("eth_getTransactionReceipt", [c.launchTransactionHash])));
  const launchEvidence = launchPair.map(r => reconcileLaunch(r, c));
  if (JSON.stringify(launchEvidence[0]) !== JSON.stringify(launchEvidence[1])) fail("rpc_launch_disagreement");
  const launchBlock = BigInt(launchEvidence[0].block);
  if (launchBlock > height || BigInt(c.startBlock) > launchBlock) fail("launch_not_finalized_or_start_late");
  const launchHeaders = await Promise.all(rpcs.map(rpc => rpc("eth_getBlockByNumber", [hex(launchBlock), false])));
  if (launchHeaders.some(b => !same(b?.hash, launchEvidence[0].blockHash))) fail("launch_not_canonical");
  let next = previous ? BigInt(previous.nextBlock) : BigInt(c.startBlock);
  if (next > height + 1n) fail("cursor_ahead");
  if (previous?.anchor) {
    const anchors = await Promise.all(rpcs.map(rpc => rpc("eth_getBlockByNumber", [hex(next - 1n), false])));
    if (anchors.some(b => !same(b?.hash, previous.anchor))) fail("cursor_anchor_mismatch");
  }
  const end = next + BigInt(c.maxBlocksPerPoll) - 1n < height ? next + BigInt(c.maxBlocksPerPoll) - 1n : height;
  const receipts = [...(previous?.receipts ?? [])];
  let count = BigInt(previous?.count ?? 0), volume = BigInt(previous?.volume ?? 0);
  let anchor = previous?.anchor ?? null;
  if (next <= end) {
    const { toEventSelector } = await import("viem");
    const topic = toEventSelector("Purchased(address,uint256,uint256)");
    const query = { address: a.sale, fromBlock: hex(next), toBlock: hex(end), topics: [topic] };
    const logs = await Promise.all(rpcs.map(rpc => rpc("eth_getLogs", [query])));
    if (sortedLogs(logs[0]) !== sortedLogs(logs[1])) fail("rpc_log_disagreement");
    const txs = [...new Set(logs[0].map(l => l.transactionHash.toLowerCase()))];
    if (txs.length !== logs[0].length) fail("multiple_purchases_per_tx");
    for (const tx of txs) {
      const pair = await Promise.all(rpcs.map(rpc => rpc("eth_getTransactionReceipt", [tx])));
      if (pair.some(r => !same(r?.transactionHash, tx))) fail("receipt_hash_mismatch");
      const parsed = pair.map(r => reconcileReceipt(r, a, c.roles.teamRecipient));
      if (JSON.stringify(parsed[0]) !== JSON.stringify(parsed[1])) fail("rpc_receipt_disagreement");
      const canonical = await Promise.all(rpcs.map(rpc => rpc("eth_getBlockByNumber", [hex(parsed[0].block), false])));
      if (canonical.some(b => !same(b?.hash, parsed[0].blockHash))) fail("receipt_not_canonical");
      receipts.push(parsed[0]); count++; volume += BigInt(parsed[0].usdcAtomic);
    }
    const blocks = await Promise.all(rpcs.map(rpc => rpc("eth_getBlockByNumber", [hex(end), false])));
    if (!hashPattern.test(blocks[0]?.hash ?? "") || !same(blocks[0].hash, blocks[1]?.hash)) fail("cursor_block_disagreement");
    anchor = blocks[0].hash; next = end + 1n;
  }
  return { fingerprint, nextBlock: next.toString(), anchor, count: count.toString(), volume: volume.toString(),
    receipts: receipts.slice(-500), finalizedBlock: height.toString(), caughtUp: next > height,
    observedAt: new Date().toISOString(), launch: launchEvidence[0], ...observations[0] };
}

export async function runNode(env = process.env) {
  const config = validateConfig(JSON.parse(await readFile(env.AJOP_NODE_CONFIG ?? "config.json", "utf8")));
  const stateDir = env.AJOP_NODE_STATE_DIR ?? "./node-state";
  await mkdir(stateDir, { recursive: true });
  const statePath = path.join(stateDir, "state.json");
  let state = null, healthy = false, error = "starting";
  try { state = JSON.parse(await readFile(statePath, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; }
  let stopped = false;
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    const ready = healthy && !!state?.observedAt && Date.now() - Date.parse(state.observedAt) <= interval * 3 + 60000;
    let status = 200, body;
    if (req.method !== "GET") { status = 405; body = { error: "method_not_allowed" }; }
    else if (req.url === "/healthz") body = { alive: !stopped };
    else if (req.url === "/readyz") { status = ready ? 200 : 503; body = { ready, error: !ready && !error ? "stale" : error, observedAt: state?.observedAt ?? null }; }
    else if (req.url === "/snapshot") { status = ready ? 200 : 503; body = { ready, error, state: state && { ...state, receipts: undefined } }; }
    else if (req.url === "/receipts") { status = ready ? 200 : 503; body = { ready, error, receipts: state?.receipts ?? [] }; }
    else { status = 404; body = { error: "not_found" }; }
    res.writeHead(status); res.end(JSON.stringify(body));
  });
  const host = env.AJOP_NODE_HOST ?? "127.0.0.1", port = Number(env.AJOP_NODE_PORT ?? 8787);
  server.listen(port, host);
  const interval = Number(env.AJOP_NODE_INTERVAL_MS ?? 30000);
  if (!Number.isSafeInteger(interval) || interval < 1000) fail("invalid_poll_interval");
  const poll = async () => {
    while (!stopped) {
      try {
        const updated = await inspectNode(config, [env.AJOP_RPC_PRIMARY, env.AJOP_RPC_SECONDARY], state);
        await writeFile(statePath + ".tmp", JSON.stringify(updated), { mode: 0o600 });
        await rename(statePath + ".tmp", statePath);
        state = updated; healthy = updated.caughtUp; error = healthy ? null : "catching_up";
      } catch (e) {
        healthy = false; error = /^[a-z0-9_]+$/.test(e.message) ? e.message : "verification_failed";
      }
      if (!stopped) await new Promise(resolve => setTimeout(resolve, interval));
    }
  };
  void poll();
  const stop = () => { stopped = true; healthy = false; server.close(); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  return { server, stop };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runNode().catch(() => { console.error("Ajolopeso Node: invalid configuration or startup failure"); process.exitCode = 1; });
}
