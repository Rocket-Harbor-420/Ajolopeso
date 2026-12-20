import { readFileSync } from "node:fs";
import { encodeDeployData, encodeFunctionData, formatEther, getContractAddress, keccak256,
  parseEther, serializeTransaction, toFunctionSelector } from "viem";
import { compileProgressive } from "./prepare-ajop-progressive-deployment.mjs";
import { prepareCoordinatorLaunch } from "./prepare-ajop-coordinator-launch.mjs";
import { estimateAjopCreation } from "./estimate-ajop-factory-deploy.mjs";

// Read-only Base quote. Launch and activation gas come from a matching local
// simulation, so those two estimates must be checked again after deployment.
const [simulationFile, decisionFile] = process.argv.slice(2);
if (!simulationFile || !decisionFile) throw Error("Provide simulation and decision JSON files.");
const simulation = JSON.parse(readFileSync(simulationFile, "utf8").replace(/^\uFEFF/, ""));
const decision = JSON.parse(readFileSync(decisionFile, "utf8").replace(/^\uFEFF/, ""));
const urls = [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL];
if (urls.some(url => !url || new URL(url).protocol !== "https:") || new Set(urls.map(url => new URL(url).origin)).size !== 2) {
  throw Error("Two distinct HTTPS Base RPC origins are required.");
}
if (simulation.scope !== "isolated-local-simulation" || simulation.chainId !== 8453 || simulation.mainnetBroadcast !== false) {
  throw Error("A local simulation is required.");
}
const artifact = compileProgressive();
const operator = decision.coordinatorOperator;
const coordinatorData = encodeDeployData({ abi: artifact.contracts.coordinator.abi,
  bytecode: "0x" + artifact.contracts.coordinator.evm.bytecode.object, args: [operator] });
const config = { ...decision.launchConfig, ...simulation.governanceScenario };
const quotes = await Promise.all(urls.map(rpcUrl => estimateAjopCreation({
  data: coordinatorData, deployer: operator, operator, rpcUrl, scope: "coordinator creation"
})));
if (quotes.some(q => q.observedNonce !== quotes[0].observedNonce)) throw Error("RPC nonce disagreement.");
const nonce = BigInt(quotes[0].observedNonce);
if (nonce + 2n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("Nonce exceeds supported range.");
const coordinator = getContractAddress({ from: operator, nonce });
const launch = prepareCoordinatorLaunch(coordinator, config);
const activationData = encodeFunctionData({ abi: artifact.contracts.sale.abi, functionName: "unpause" });
if (simulation.compiler !== artifact.compiler || simulation.coordinatorDataKeccak256 !== keccak256(coordinatorData) ||
    simulation.launchDataKeccak256 !== launch.dataKeccak256 || simulation.activationDataKeccak256 !== keccak256(activationData)) {
  throw Error("Simulation does not match current bytecode and launch parameters.");
}
const max = values => values.reduce((a, b) => a > b ? a : b, 0n);
const cushion = value => (BigInt(value) * 12000n + 9999n) / 10000n;
const limits = [max(quotes.map(q => BigInt(q.gasLimitWithBuffer))),
  cushion(simulation.launchCall.estimateGas), cushion(simulation.activationCall.estimateGas)];
const fee = max(quotes.map(q => BigInt(q.maxFeePerGasWei)));
const tip = max(quotes.map(q => BigInt(q.priorityFeePerGasWei)));
const oracle = "0x420000000000000000000000000000000000000f";
const word = n => n.toString(16).padStart(64, "0");
let rpcId = 0;
async function rpc(url, method, params) {
  try {
    const res = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }) });
    const body = await res.json();
    if (!res.ok || body.error || !/^0x[0-9a-f]+$/i.test(body.result || "")) throw Error();
    return BigInt(body.result);
  } catch { throw Error("Read-only RPC failed for " + method + "."); }
}
const costs = await Promise.all(quotes.map(async (q, i) => {
  const block = "0x" + BigInt(q.block).toString(16);
  // The future sale address is not deployed yet. A 20-byte destination has the
  // same encoded length; the L1 upper-bound oracle uses the full byte length.
  const transactions = [
    { data: coordinatorData }, { to: coordinator, data: launch.data }, { to: coordinator, data: activationData }
  ];
  const components = [];
  for (const [index, tx] of transactions.entries()) {
    const encoded = serializeTransaction({ type: "eip1559", chainId: 8453, nonce: Number(nonce) + index,
      gas: limits[index], maxFeePerGas: fee, maxPriorityFeePerGas: tip, value: 0n, ...tx },
      { r: "0x" + "11".repeat(32), s: "0x" + "22".repeat(32), yParity: 1 });
    const [l1, op] = await Promise.all([
      rpc(urls[i], "eth_call", [{ to: oracle, data: toFunctionSelector("getL1FeeUpperBound(uint256)") + word(BigInt((encoded.length-2)/2)) }, block]),
      rpc(urls[i], "eth_call", [{ to: oracle, data: toFunctionSelector("getOperatorFee(uint256)") + word(limits[index]) }, block])
    ]);
    components.push(limits[index] * fee + l1 + op);
  }
  return { block: q.block, balance: parseEther(q.balanceEth), components };
}));
const maxCosts = limits.map((_, index) => max(costs.map(c => c.components[index])));
const total = maxCosts.reduce((a, b) => a + b, 0n);
const balance = costs.reduce((a, b) => a < b.balance ? a : b.balance, costs[0].balance);
console.log(JSON.stringify({ scope: "read-only-mainnet-fee-scenario", chainId: 8453,
  observedAt: new Date().toISOString(), expiresAt: new Date(Date.now()+300000).toISOString(),
  operator, nonce: nonce.toString(), predictedCoordinator: coordinator,
  governanceScenario: simulation.governanceScenario, governanceApproved: false,
  blocks: quotes.map(q => q.block), gasLimits: limits.map(String), maxFeePerGasWei: fee.toString(),
  feeEth: { coordinator: formatEther(maxCosts[0]), launch: formatEther(maxCosts[1]), activation: formatEther(maxCosts[2]), total: formatEther(total) },
  balanceEth: formatEther(balance), estimatedShortfallWei: (total > balance ? total-balance : 0n).toString(),
  signed: false, broadcast: false, limits: ["Launch and activation gas are local estimates, not mainnet simulations.",
    "Excludes liquidity inventory, purchase gas, verification, ongoing operations and future fee changes.",
    "Requote and simulate each transaction after its prerequisites exist."] }, null, 2));
