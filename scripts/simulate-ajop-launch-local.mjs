import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

// This harness accepts only the dedicated loopback Hardhat node.
const endpoint = "http://127.0.0.1:18545";
const repo = process.cwd();
if (!repo || new URL(endpoint).hostname !== "127.0.0.1") throw Error("Local repository and loopback RPC required.");
const load = file => import(pathToFileURL(path.join(repo, file)).href);
const { encodeDeployData, decodeEventLog, toFunctionSelector } = createRequire(path.join(repo, "package.json"))("viem");
const { prepareComponents } = await load("scripts/prepare-ajop-components.mjs");
const { prepareAjopLaunch, DEVELOPER_UNLOCK_AT } = await load("scripts/prepare-ajop-launch.mjs");
const artifact = JSON.parse(await readFile(path.join(repo, "out-solcjs/ajop-launch/AjopLaunchFactory.json"), "utf8"));
let id = 0;
async function rpc(method, params = []) {
  const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), redirect: "error" });
  const body = await response.json();
  if (!response.ok || body.error) throw Error(method + ": " + (body.error?.message ?? response.status));
  return body.result;
}
const metadata = await rpc("hardhat_metadata");
if (!metadata?.instanceId || BigInt(await rpc("eth_chainId")) !== 8453n) throw Error("Expected local Hardhat chain.");
// Minimal local stand-in for the USDC decimals() call during sale construction.
await rpc("hardhat_setCode", ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "0x600660005260206000f3"]);
const accounts = await rpc("eth_accounts");
const [operator, developer, recipient, lpRecipient] = accounts;
async function transact(tx) {
  const gas = await rpc("eth_estimateGas", [{ from: operator, ...tx }]);
  const hash = await rpc("eth_sendTransaction", [{ from: operator, ...tx, gas }]);
  const receipt = await rpc("eth_getTransactionReceipt", [hash]);
  if (!receipt || receipt.status !== "0x1") throw Error("Local transaction failed.");
  return { address: receipt.contractAddress, estimatedGas: BigInt(gas).toString(),
    usedGas: BigInt(receipt.gasUsed).toString(), logs: receipt.logs };
}
const base = { supply: (42000000000000n * 10n**18n).toString() };
const supply = BigInt(base.supply);
const now = BigInt(Math.floor(Date.now()/1000));
const factoryTx = await transact({ data: encodeDeployData({ abi: artifact.contract.abi,
  bytecode: "0x" + artifact.contract.evm.bytecode.object, args: [operator] }), value: "0x0" });
const components = prepareComponents({ factory: factoryTx.address, lpRecipient,
  votingDelayBlocks: "1", votingPeriodBlocks: "10", executionDelayBlocks: "2", quorumBps: "100" }, artifact.components);
const liquidityTx = await transact(components.liquidity);
const budgetTx = await transact(components.budget);
const inventory = supply * 40n / 100n;
const launch = { supply: supply.toString(), developer, developerShareBps: 500,
  developerUnlockAt: DEVELOPER_UNLOCK_AT.toString(), liquidityManager: liquidityTx.address,
  budgetVault: budgetTx.address, stakingBudget: (supply / 10n).toString(), stakingDuration: "86400",
  stakingRefundRecipient: recipient, saleOwner: operator, unsoldRecipient: recipient,
  saleStartsAt: (now + 3600n).toString(), saleEndsAt: (now + 86400n).toString(),
  tierCaps: [inventory.toString()], ajopPerUsdc: ["100"],
  milestoneThresholds: [1n, 2n, 3n].map(n => (inventory * n / 4n).toString()),
  milestoneBeneficiaries: [recipient, recipient, recipient],
  otherAllocations: [{ recipient, amount: (supply / 20n).toString() }] };
const prepared = prepareAjopLaunch({ operator, factoryAddress: factoryTx.address, launch }, artifact);
const launchTx = await transact(prepared.launchCall);
const events = [];
let launched;
for (const log of launchTx.logs) {
  try { const event = decodeEventLog({ abi: artifact.contract.abi, data: log.data, topics: log.topics });
    if (event.eventName === "LaunchCreated") { events.push(event.eventName); launched = event.args; } } catch {}
}
if (events.length !== 1) throw Error("LaunchCreated event missing.");
async function readUint(to, signature) {
  return BigInt(await rpc("eth_call", [{ to, data: toFunctionSelector(signature) }, "latest"]));
}
if (await readUint(launched.sale, "paused()") !== 1n ||
    await readUint(launched.token, "totalSupply()") !== supply) throw Error("Launch state mismatch.");
const withoutLogs = ({ logs, ...tx }) => tx;
const report = { localSimulationOnly: true, chainId: 8453, scenarioOnly: true,
  factory: withoutLogs(factoryTx), liquidity: withoutLogs(liquidityTx), budget: withoutLogs(budgetTx),
  launch: withoutLogs(launchTx), launchEventObserved: true, saleInitiallyPaused: true, fixedSupplyVerified: true,
  totalUsedGas: [factoryTx, liquidityTx, budgetTx, launchTx].reduce((a, x) => a + BigInt(x.usedGas), 0n).toString(),
  launchAbove16777216Gas: BigInt(launchTx.estimatedGas) > 16777216n,
  limitations: "Local Cancun EVM, not Base execution or a mainnet transaction. No approved production configuration." };
console.log(JSON.stringify(report, null, 2));
