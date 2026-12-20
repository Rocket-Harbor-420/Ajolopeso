import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeDeployData, encodeFunctionData, getAddress, keccak256 } from "viem";
import { compileProgressive } from "./prepare-ajop-progressive-deployment.mjs";
import { prepareCoordinatorLaunch } from "./prepare-ajop-coordinator-launch.mjs";
import { monitorProgressiveAjop } from "./monitor-ajop-progressive.mjs";
import { verifyCoordinatorDeployment } from "./verify-ajop-coordinator-deployment.mjs";

// Starts its own loopback-only Anvil. All transactions and impersonation are local.
// Governance values are scenario inputs until explicitly approved by the operator.
const binary = process.env.ANVIL_BIN;
if (!binary) throw Error("Set ANVIL_BIN to the local Anvil executable.");
const decision = JSON.parse(readFileSync("docs/launch/ajop-launch-decisions-2026-12-20.json", "utf8"));
const config = { ...decision.launchConfig, votingSeconds: 604800, executionDelaySeconds: 172800, quorumBps: 100 };
const operator = getAddress(decision.coordinatorOperator);
const artifact = compileProgressive();
const listener = createServer();
await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const child = spawn(binary, ["--host", "127.0.0.1", "--port", String(port), "--chain-id", "8453", "--silent"],
  { windowsHide: true, stdio: "ignore" });
const url = "http://127.0.0.1:" + port;
let requestId = 0, startupError;
child.on("error", error => { startupError = error; });
async function rpc(method, params = []) {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }), signal: AbortSignal.timeout(10000) });
  const body = await response.json();
  if (!response.ok || body.error || !("result" in body)) throw Error(method + " failed: " + (body.error?.message || response.status));
  return body.result;
}
async function send(transaction) {
  const estimate = await rpc("eth_estimateGas", [{ from: operator, ...transaction }]);
  const gas = "0x" + ((BigInt(estimate) * 120n + 99n) / 100n).toString(16);
  const hash = await rpc("eth_sendTransaction", [{ from: operator, ...transaction, gas }]);
  let receipt;
  for (let i = 0; i < 100 && !receipt; i++) {
    receipt = await rpc("eth_getTransactionReceipt", [hash]);
    if (!receipt) await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (receipt?.status !== "0x1") throw Error("Local transaction failed.");
  return { estimateGas: BigInt(estimate).toString(), usedGas: BigInt(receipt.gasUsed).toString(), receipt };
}
async function read(address, abi, functionName, args = []) {
  const data = encodeFunctionData({ abi, functionName, args });
  return decodeFunctionResult({ abi, functionName, data: await rpc("eth_call", [{ to: address, data }, "latest"]) });
}
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (startupError || child.exitCode !== null) throw Error("Local Anvil failed to start.");
    try { await rpc("anvil_nodeInfo"); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  if (!ready || BigInt(await rpc("eth_chainId")) !== 8453n) throw Error("Local Anvil is unavailable.");
  await rpc("anvil_impersonateAccount", [operator]);
  await rpc("anvil_setBalance", [operator, "0x56BC75E2D63100000"]);
  const coordinatorArtifact = artifact.contracts.coordinator;
  const creation = encodeDeployData({ abi: coordinatorArtifact.abi, bytecode: "0x" + coordinatorArtifact.evm.bytecode.object, args: [operator] });
  const first = await send({ data: creation, value: "0x0" });
  const coordinator = getAddress(first.receipt.contractAddress);
  const call = prepareCoordinatorLaunch(coordinator, config);
  const second = await send({ to: coordinator, data: call.data, value: "0x0" });
  const addresses = {};
  for (const key of ["token", "sale", "liquidity", "budget", "proceeds"]) {
    addresses[key] = await read(coordinator, coordinatorArtifact.abi, key);
    assert.notEqual(addresses[key], "0x0000000000000000000000000000000000000000");
  }
  const tokenAbi = artifact.contracts.token.abi;
  const vault = await read(addresses.token, tokenAbi, "teamVault");
  assert.equal(await read(addresses.token, tokenAbi, "totalSupply"), 4200000000000n * 10n**18n);
  assert.equal(await read(addresses.token, tokenAbi, "balanceOf", [config.operatorRecipient]), 2100000000000n * 10n**18n);
  assert.equal(await read(addresses.token, tokenAbi, "balanceOf", [vault]), 2100000000000n * 10n**18n);
  assert.equal(getAddress(await read(addresses.sale, artifact.contracts.sale.abi, "owner")), getAddress(config.saleOwner));
  assert.equal(await read(addresses.sale, artifact.contracts.sale.abi, "paused"), true);
  assert.equal(getAddress(await read(addresses.liquidity, artifact.contracts.liquidity.abi, "lpRecipient")), getAddress(config.lpRecipient));
  // Exercise the monitor against the actual locally deployed contracts. The two
  // dependency addresses are stubbed because this isolated chain is not Base.
  const tokenDeployer = await read(coordinator, coordinatorArtifact.abi, "tokenDeployer");
  const monitored = { coordinator, tokenDeployer, token: addresses.token, teamVault: vault,
    sale: addresses.sale, proceeds: addresses.proceeds, liquidity: addresses.liquidity, budget: addresses.budget };
  const usdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const router = "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24";
  const hashes = {};
  for (const [role, target] of Object.entries(monitored)) hashes[role] = keccak256(await rpc("eth_getCode", [target, "latest"]));
  hashes.usdc = hashes.router = keccak256("0x6000");
  const localMonitorFetch = async (_origin, init) => {
    const req = JSON.parse(init.body);
    // Anvil does not model Base finality. Treat its latest block as finalized
    // only inside this isolated simulation.
    if (req.method === "eth_getBlockByNumber" && req.params[0] === "finalized") {
      req.params[0] = "latest";
      return fetch(url, { ...init, body: JSON.stringify(req) });
    }
    const target = String(req.params?.[0]?.to ?? req.params?.[0]).toLowerCase();
    if (req.method === "eth_getCode" && [usdc.toLowerCase(), router.toLowerCase()].includes(target)) {
      return Response.json({ jsonrpc: "2.0", id: req.id, result: "0x6000" });
    }
    if (req.method === "eth_call" && target === usdc.toLowerCase()) {
      const selector = req.params[0].data.slice(0, 10);
      if (!["0x313ce567", "0x70a08231"].includes(selector)) throw Error("Unexpected local USDC call.");
      return Response.json({ jsonrpc: "2.0", id: req.id, result: "0x" + (selector === "0x313ce567" ? "6" : "0").padStart(64, "0") });
    }
    return fetch(url, init);
  };
  const monitorConfig = { addresses: monitored, codeHashes: hashes, launchTransactionHash: second.receipt.transactionHash, roles: { operator, ...Object.fromEntries(
    ["operatorRecipient", "teamBeneficiary", "lpRecipient", "saleOwner"].map(key => [key, config[key]])) },
    governance: { votingSeconds: config.votingSeconds, executionDelaySeconds: config.executionDelaySeconds, quorumBps: config.quorumBps },
    expectPaused: true, maxFinalizedAgeSeconds: 3600 };
  const verifiedCoordinator = await verifyCoordinatorDeployment(artifact, {
    operator, deployer: operator, transactionHash: first.receipt.transactionHash
  }, ["https://local-one.example", "https://local-two.example"], localMonitorFetch);
  assert.equal(getAddress(verifiedCoordinator.coordinator), coordinator);
  assert.equal(getAddress(verifiedCoordinator.tokenDeployer), getAddress(tokenDeployer));
  const monitoredPaused = await monitorProgressiveAjop(monitorConfig, ["https://local-one.example", "https://local-two.example"], localMonitorFetch);
  assert.deepEqual(monitoredPaused.alerts, []);
  assert.equal(getAddress(config.saleOwner), operator, "local activation requires the configured sale owner");
  const activationData = encodeFunctionData({ abi: artifact.contracts.sale.abi, functionName: "unpause" });
  const activation = await send({ to: addresses.sale, data: activationData, value: "0x0" });
  assert.equal(await read(addresses.sale, artifact.contracts.sale.abi, "paused"), false);
  monitorConfig.expectPaused = false;
  const monitoredActive = await monitorProgressiveAjop(monitorConfig, ["https://local-one.example", "https://local-two.example"], localMonitorFetch);
  assert.deepEqual(monitoredActive.alerts, []);
  const { receipt: _firstReceipt, ...firstGas } = first;
  const { receipt: _secondReceipt, ...secondGas } = second;
  const { receipt: _activationReceipt, ...activationGas } = activation;
  console.log(JSON.stringify({ scope: "isolated-local-simulation", chainId: 8453, compiler: artifact.compiler,
    coordinatorDataKeccak256: keccak256(creation), launchDataKeccak256: call.dataKeccak256,
    governanceScenario: { votingSeconds: config.votingSeconds, executionDelaySeconds: config.executionDelaySeconds, quorumBps: config.quorumBps },
    activationDataKeccak256: keccak256(activationData), governanceApproved: false,
    coordinatorCreation: firstGas, launchCall: secondGas, activationCall: activationGas, launchCalldataBytes: (call.data.length-2)/2,
    verified: ["initial allocation", "team vault balance", "sale owner", "LP recipient", "sale initially paused", "local activation", "coordinator and token deployer runtime", "progressive monitor against local contracts with stubbed USDC/router"],
    mainnetBroadcast: false }, null, 2));
} finally {
  child.kill();
}
