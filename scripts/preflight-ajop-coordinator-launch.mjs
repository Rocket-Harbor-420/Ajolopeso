import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { decodeFunctionResult, encodeFunctionData, keccak256, parseAbi, formatEther } from "viem";
import { prepareCoordinatorLaunch } from "./prepare-ajop-coordinator-launch.mjs";
import { estimateBasePilotFees } from "./base-pilot-fees.mjs";

const abi = parseAbi(["function operator() view returns (address)", "function token() view returns (address)",
  "function sale() view returns (address)"]);
const allowed = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_call",
  "eth_estimateGas", "eth_getBalance", "eth_getTransactionCount", "eth_gasPrice"]);
const quantity = v => {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw Error("Invalid RPC quantity.");
  return BigInt(v);
};
const hex = n => "0x" + n.toString(16);
const zero = "0x0000000000000000000000000000000000000000";
const same = (a,b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();

// Read-only. The allowlist excludes all signing and transaction submission methods.
export async function preflightCoordinatorLaunch({ coordinator, operator, config, evidence, urls, fetchImpl = fetch, now = Date.now }) {
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(v => {
    try { const u = new URL(v); return u.protocol !== "https:" || !!(u.username || u.password || u.hash); } catch { return true; }
  }) || new Set(urls.map(v => new URL(v).origin)).size !== 2) throw Error("Two distinct HTTPS RPC origins required.");
  if (!same(evidence.coordinator, coordinator) || Number(evidence.chainId) !== 8453 ||
      !Array.isArray(evidence.runtimeHashes) || evidence.runtimeHashes.length !== 2) throw Error("Invalid deployment evidence.");
  const call = prepareCoordinatorLaunch(coordinator, config);
  function makeRpc(url) {
    let id = 0;
    return async (method, params) => {
      if (!allowed.has(method)) throw Error("RPC method denied.");
      const requestId = ++id;
      try {
        const response = await fetchImpl(url, { method: "POST", redirect: "error", cache: "no-store",
          headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15000),
          body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }) });
        const body = await response.json();
        if (!response.ok || body.id !== requestId || body.error || !Object.hasOwn(body, "result")) throw Error();
        return body.result;
      } catch { throw Error("RPC failed: " + method); }
    };
  }
  const rpcs = urls.map(makeRpc);
  const heads = await Promise.all(rpcs.map(async rpc => {
    if (quantity(await rpc("eth_chainId", [])) !== 8453n) throw Error("Base Mainnet required.");
    return quantity((await rpc("eth_getBlockByNumber", ["finalized", false]))?.number);
  }));
  const block = hex(heads[0] < heads[1] ? heads[0] : heads[1]);
  const observations = await Promise.all(rpcs.map(async rpc => {
    const header = await rpc("eth_getBlockByNumber", [block, false]);
    if (!/^0x[0-9a-f]{64}$/i.test(header?.hash || "")) throw Error("Invalid finalized block.");
    const codes = await Promise.all([coordinator, evidence.tokenDeployer].map(a => rpc("eth_getCode", [a, block])));
    if (codes.some((code,i) => !same(keccak256(code), evidence.runtimeHashes[i]))) throw Error("Runtime hash mismatch.");
    const read = async name => decodeFunctionResult({ abi, functionName: name,
      data: await rpc("eth_call", [{ to: coordinator, data: encodeFunctionData({ abi, functionName: name }) }, block]) });
    const [owner, token, sale] = await Promise.all(["operator", "token", "sale"].map(read));
    if (!same(owner, operator) || !same(token, zero) || !same(sale, zero)) throw Error("Coordinator state differs from launch preconditions.");
    const tx = { from: operator, to: coordinator, data: call.data, value: "0x0" };
    const [balance, gas, gasPrice, result] = await Promise.all([
      rpc("eth_getBalance", [operator, block]), rpc("eth_estimateGas", [tx, block]),
      rpc("eth_gasPrice", []), rpc("eth_call", [tx, block])
    ]);
    if (result !== "0x") throw Error("Unexpected launch simulation result.");
    const fees = await estimateBasePilotFees({ rpc, block, header, payer: operator, token: coordinator,
      data: call.data, gas: quantity(gas), gasPrice: quantity(gasPrice) });
    const pendingNonce = quantity(await rpc("eth_getTransactionCount", [operator, "pending"]));
    if (pendingNonce !== fees.nonce) throw Error("Pending nonce differs from finalized nonce.");
    return { hash: header.hash, balance: quantity(balance), gas: quantity(gas), baseFee: quantity(header.baseFeePerGas), fees };
  }));
  const [a,b] = observations;
  if (!same(a.hash,b.hash) || a.balance !== b.balance || a.fees.nonce !== b.fees.nonce) throw Error("RPC observations disagree.");
  const max = key => a.fees[key] > b.fees[key] ? a.fees[key] : b.fees[key];
  const gasLimit = max("gasLimit"), maxFee = max("maxFeePerGas");
  const priorityA = a.fees.maxFeePerGas - 2n*a.baseFee, priorityB = b.fees.maxFeePerGas - 2n*b.baseFee;
  const priority = priorityA > priorityB ? priorityA : priorityB;
  const ceiling = gasLimit * maxFee + max("l1Fee") + max("operatorFee");
  const observedAt = now();
  return { kind: "read-only-coordinator-launch-preflight", chainId: 8453, coordinator, operator,
    block: quantity(block).toString(), blockHash: a.hash, observedAt: new Date(observedAt).toISOString(),
    expiresAt: new Date(observedAt + 300000).toISOString(),
    dataKeccak256: call.dataKeccak256, estimatedGas: observations.map(x => x.gas.toString()),
    estimatedTotalWei: ceiling.toString(), estimatedTotalEth: formatEther(ceiling),
    balanceWei: a.balance.toString(), fundingShortfallWei: (ceiling > a.balance ? ceiling-a.balance : 0n).toString(),
    nonce: a.fees.nonce.toString(), signed: false, broadcast: false,
    unsignedTransaction: { type: "0x2", chainId: "0x2105", from: operator, to: coordinator, value: "0x0",
      nonce: hex(a.fees.nonce), gas: hex(gasLimit), maxFeePerGas: hex(maxFee),
      maxPriorityFeePerGas: hex(priority), data: call.data },
    note: "Simulation only. Fees and nonce can change. Launch mints the initial allocation and leaves sales paused." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [decisionsFile, evidenceFile] = process.argv.slice(2);
  if (!decisionsFile || !evidenceFile) throw Error("Provide decisions and finalized deployment evidence files.");
  const decisions = JSON.parse(readFileSync(decisionsFile, "utf8"));
  const evidence = JSON.parse(readFileSync(evidenceFile, "utf8"));
  const urls = [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL];
  console.log(JSON.stringify(await preflightCoordinatorLaunch({ coordinator: evidence.coordinator,
    operator: decisions.coordinatorOperator, config: decisions.launchConfig, evidence, urls }), null, 2));
}
