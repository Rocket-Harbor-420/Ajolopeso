import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  createPublicClient,
  decodeEventLog,
  http,
  keccak256,
  toBytes,
} from "viem";
import { arbitrumSepolia } from "viem/chains";

const CHAIN_ID = 421614;
const OPERATOR = "0x556cA364EA9512fca9E501349630EfF15f16B9a9";
const GUARDIAN = "0x1c4a9c99A076F8220529DeF180b3C128D1538584";
const WAD = 10n ** 18n;
const EXPECTED_CHILDREN = [
  "governanceTimelock",
  "liquidityTreasury",
  "developmentTreasury",
  "mockUsdt0",
  "mockFeed",
  "ajop",
  "axo",
  "vesting",
  "reserve",
];

function fail(message) {
  throw new Error(`Bootstrap verification failed: ${message}`);
}

function requireEqual(actual, expected, label) {
  if (typeof actual === "string" && typeof expected === "string") {
    if (actual.toLowerCase() !== expected.toLowerCase()) {
      fail(`${label} mismatch`);
    }
    return;
  }
  if (actual !== expected) fail(`${label} mismatch`);
}

function loadArtifact(root, relativePath) {
  return readFile(path.join(root, relativePath), "utf8").then(JSON.parse);
}

const transactionHash = process.argv[2];
if (!/^0x[0-9a-fA-F]{64}$/.test(transactionHash ?? "")) {
  fail("usage: npm run verify:bootstrap:testnet -- <deployment-tx-hash>");
}

const root = process.cwd();
const rpcUrl = process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc";
const [bootstrapArtifact, ajopArtifact, axoArtifact, reserveArtifact, vestingArtifact, treasuryArtifact, timelockArtifact] = await Promise.all([
  loadArtifact(root, "out/ArbitrumSepoliaBootstrap.sol/ArbitrumSepoliaBootstrap.json"),
  loadArtifact(root, "out/Ajolopeso.sol/Ajolopeso.json"),
  loadArtifact(root, "out/Axolote.sol/Axolote.json"),
  loadArtifact(root, "out/AjolopesoReserve.sol/AjolopesoReserve.json"),
  loadArtifact(root, "out/AxoloteVesting.sol/AxoloteVesting.json"),
  loadArtifact(root, "out/ArbitrumSepoliaBootstrap.sol/OperatorTestnetTreasury.json"),
  loadArtifact(root, "out/TimelockController.sol/TimelockController.json"),
]);

const client = createPublicClient({ chain: arbitrumSepolia, transport: http(rpcUrl) });
const chainId = await client.getChainId();
requireEqual(chainId, CHAIN_ID, "RPC chain ID");

const [transaction, receipt] = await Promise.all([
  client.getTransaction({ hash: transactionHash }),
  client.getTransactionReceipt({ hash: transactionHash }),
]);
requireEqual(transaction.from, OPERATOR, "transaction sender");
requireEqual(transaction.chainId, CHAIN_ID, "transaction chain ID");
requireEqual(transaction.to, null, "transaction type (must create the bootstrap)");
requireEqual(receipt.status, "success", "deployment receipt status");
if (!receipt.contractAddress) fail("receipt has no bootstrap contract address");

let deploymentEvent;
for (const log of receipt.logs) {
  try {
    const decoded = decodeEventLog({ abi: bootstrapArtifact.abi, data: log.data, topics: log.topics });
    if (decoded.eventName === "TestnetDeploymentCompleted") {
      if (deploymentEvent) fail("receipt contains multiple bootstrap deployment events");
      deploymentEvent = { address: log.address, args: decoded.args };
    }
  } catch (error) {
    if (error.message?.startsWith("Bootstrap verification failed:")) throw error;
  }
}
if (!deploymentEvent) fail("receipt has no TestnetDeploymentCompleted event");
requireEqual(deploymentEvent.address, receipt.contractAddress, "deployment event address");
requireEqual(deploymentEvent.args.bootstrap, receipt.contractAddress, "event bootstrap address");
requireEqual(deploymentEvent.args.guardian, GUARDIAN, "event guardian");
requireEqual(deploymentEvent.args.maxAjopSupply, 1_000n * WAD, "event AJOP cap");
requireEqual(deploymentEvent.args.maxAxoSupply, 10_000n * WAD, "event AXO cap");
requireEqual(deploymentEvent.args.maxPriceAge, 86_400n, "event oracle age");

const bootstrap = receipt.contractAddress;
const bootstrapCode = await client.getCode({ address: bootstrap });
if (!bootstrapCode || bootstrapCode === "0x") fail("bootstrap has no deployed bytecode");
const bootstrapRead = (functionName) => client.readContract({ address: bootstrap, abi: bootstrapArtifact.abi, functionName });
const getterNames = {
  governanceTimelock: "governanceTimelock",
  liquidityTreasury: "liquidityTreasury",
  developmentTreasury: "developmentTreasury",
  mockUsdt0: "mockUsdt0",
  mockFeed: "mockFeed",
  ajop: "ajop",
  axo: "axo",
  vesting: "vesting",
  reserve: "reserve",
};

const children = Object.fromEntries(await Promise.all(EXPECTED_CHILDREN.map(async (key) => [key, await bootstrapRead(getterNames[key])])))
for (const key of EXPECTED_CHILDREN) {
  requireEqual(children[key], deploymentEvent.args[key], `event/getter ${key}`);
  const code = await client.getCode({ address: children[key] });
  if (!code || code === "0x") fail(`${key} has no deployed bytecode`);
}
requireEqual(await bootstrapRead("OPERATOR"), OPERATOR, "bootstrap operator");
requireEqual(await bootstrapRead("GOVERNANCE_DELAY"), 172_800n, "bootstrap governance delay");
requireEqual(await bootstrapRead("ARBITRUM_SEPOLIA_CHAIN_ID"), BigInt(CHAIN_ID), "bootstrap chain constant");

const read = (abi, address, functionName, args = []) => client.readContract({ address, abi: Array.isArray(abi) ? abi : [abi], functionName, args });
const [ajopManager, ajopName, ajopSymbol, ajopSupply, ajopAdmin, ajopBootstrapAdmin,
  axoSale, axoMaxSupply, axoSupply, axoAdmin, axoBootstrapAdmin,
  vestingToken, vestingSale,
  reserveAjop, reserveAxo, reserveVesting, reserveAsset, reserveFeed, reserveOperator, reserveLiquidity,
  reserveDevelopment, reserveGuardian, guardianConfigured, issuanceEnabled, maxAjopSupply, maxPriceAge,
  reserveAdmin, saleAdmin, emergencyPauser, reserveBootstrapAdmin, reserveBootstrapSale,
  timelockDelay, proposerRole, cancellerRole, executorRole, timelockAdmin, bootstrapProposer,
  bootstrapCanceller, openExecutor, mockAssetDecimals, mockFeedDecimals, mockFeedPrice,
  liquidityOperator, developmentOperator] = await Promise.all([
  read(ajopArtifact.abi, children.ajop, "reserveManager"),
  read(ajopArtifact.abi, children.ajop, "name"),
  read(ajopArtifact.abi, children.ajop, "symbol"),
  read(ajopArtifact.abi, children.ajop, "totalSupply"),
  read(ajopArtifact.abi, children.ajop, "hasRole", ["0x" + "00".repeat(32), children.governanceTimelock]),
  read(ajopArtifact.abi, children.ajop, "hasRole", ["0x" + "00".repeat(32), bootstrap]),
  read(axoArtifact.abi, children.axo, "packageSale"),
  read(axoArtifact.abi, children.axo, "maxSupply"),
  read(axoArtifact.abi, children.axo, "totalSupply"),
  read(axoArtifact.abi, children.axo, "hasRole", ["0x" + "00".repeat(32), children.governanceTimelock]),
  read(axoArtifact.abi, children.axo, "hasRole", ["0x" + "00".repeat(32), bootstrap]),
  read(vestingArtifact.abi, children.vesting, "axo"),
  read(vestingArtifact.abi, children.vesting, "packageSale"),
  read(reserveArtifact.abi, children.reserve, "ajop"),
  read(reserveArtifact.abi, children.reserve, "axo"),
  read(reserveArtifact.abi, children.reserve, "vesting"),
  read(reserveArtifact.abi, children.reserve, "reserveAsset"),
  read(reserveArtifact.abi, children.reserve, "reserveAssetMxnFeed"),
  read(reserveArtifact.abi, children.reserve, "operator"),
  read(reserveArtifact.abi, children.reserve, "liquidityTreasury"),
  read(reserveArtifact.abi, children.reserve, "developmentTreasury"),
  read(reserveArtifact.abi, children.reserve, "emergencyGuardian"),
  read(reserveArtifact.abi, children.reserve, "emergencyGuardianConfigured"),
  read(reserveArtifact.abi, children.reserve, "issuanceEnabled"),
  read(reserveArtifact.abi, children.reserve, "maxAjopSupply"),
  read(reserveArtifact.abi, children.reserve, "maxPriceAge"),
  read(reserveArtifact.abi, children.reserve, "hasRole", ["0x" + "00".repeat(32), children.governanceTimelock]),
  read(reserveArtifact.abi, children.reserve, "hasRole", [keccak256(toBytes("SALE_ADMIN_ROLE")), children.governanceTimelock]),
  read(reserveArtifact.abi, children.reserve, "hasRole", [keccak256(toBytes("EMERGENCY_PAUSER_ROLE")), GUARDIAN]),
  read(reserveArtifact.abi, children.reserve, "hasRole", ["0x" + "00".repeat(32), bootstrap]),
  read(reserveArtifact.abi, children.reserve, "hasRole", [keccak256(toBytes("SALE_ADMIN_ROLE")), bootstrap]),
  read(timelockArtifact.abi, children.governanceTimelock, "getMinDelay"),
  read(timelockArtifact.abi, children.governanceTimelock, "PROPOSER_ROLE"),
  read(timelockArtifact.abi, children.governanceTimelock, "CANCELLER_ROLE"),
  read(timelockArtifact.abi, children.governanceTimelock, "EXECUTOR_ROLE"),
  read(timelockArtifact.abi, children.governanceTimelock, "hasRole", ["0x" + "00".repeat(32), children.governanceTimelock]),
  read(timelockArtifact.abi, children.governanceTimelock, "hasRole", [keccak256(toBytes("PROPOSER_ROLE")), bootstrap]),
  read(timelockArtifact.abi, children.governanceTimelock, "hasRole", [keccak256(toBytes("CANCELLER_ROLE")), bootstrap]),
  read(timelockArtifact.abi, children.governanceTimelock, "hasRole", [keccak256(toBytes("EXECUTOR_ROLE")), "0x0000000000000000000000000000000000000000"]),
  read({ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] }, children.mockUsdt0, "decimals"),
  read({ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] }, children.mockFeed, "decimals"),
  read({ type: "function", name: "answer", stateMutability: "view", inputs: [], outputs: [{ type: "int256" }] }, children.mockFeed, "answer"),
  read(treasuryArtifact.abi, children.liquidityTreasury, "operator"),
  read(treasuryArtifact.abi, children.developmentTreasury, "operator"),
]);

requireEqual(ajopManager, children.reserve, "AJOP reserve manager");
requireEqual(ajopName, "Ajolopeso", "AJOP name");
requireEqual(ajopSymbol, "AJOP", "AJOP symbol");
requireEqual(ajopSupply, 0n, "initial AJOP supply");
requireEqual(ajopAdmin, true, "AJOP timelock admin role");
requireEqual(ajopBootstrapAdmin, false, "AJOP bootstrap admin renunciation");
requireEqual(axoSale, children.reserve, "AXO package sale");
requireEqual(axoMaxSupply, 10_000n * WAD, "AXO cap");
requireEqual(axoSupply, 0n, "initial AXO supply");
requireEqual(axoAdmin, true, "AXO timelock admin role");
requireEqual(axoBootstrapAdmin, false, "AXO bootstrap admin renunciation");
requireEqual(vestingToken, children.axo, "vesting AXO token");
requireEqual(vestingSale, children.reserve, "vesting package sale");
requireEqual(reserveAjop, children.ajop, "reserve AJOP reference");
requireEqual(reserveAxo, children.axo, "reserve AXO reference");
requireEqual(reserveVesting, children.vesting, "reserve vesting reference");
requireEqual(reserveAsset, children.mockUsdt0, "reserve asset reference");
requireEqual(reserveFeed, children.mockFeed, "reserve feed reference");
requireEqual(reserveOperator, OPERATOR, "reserve operator");
requireEqual(reserveLiquidity, children.liquidityTreasury, "reserve liquidity treasury");
requireEqual(reserveDevelopment, children.developmentTreasury, "reserve development treasury");
requireEqual(reserveGuardian, GUARDIAN, "configured guardian");
requireEqual(guardianConfigured, true, "guardian configured flag");
requireEqual(issuanceEnabled, false, "issuance disabled state");
requireEqual(maxAjopSupply, 1_000n * WAD, "AJOP cap");
requireEqual(maxPriceAge, 86_400n, "maximum oracle price age");
requireEqual(reserveAdmin, true, "reserve timelock admin role");
requireEqual(saleAdmin, true, "reserve timelock sale role");
requireEqual(emergencyPauser, true, "guardian emergency pause role");
requireEqual(reserveBootstrapAdmin, false, "reserve bootstrap admin renunciation");
requireEqual(reserveBootstrapSale, false, "reserve bootstrap sale role renunciation");
requireEqual(timelockDelay, 172_800n, "timelock delay");
requireEqual(timelockAdmin, true, "timelock self-admin role");
requireEqual(bootstrapProposer, true, "bootstrap proposer role");
requireEqual(bootstrapCanceller, true, "bootstrap canceller role");
requireEqual(openExecutor, true, "open executor role");
requireEqual(mockAssetDecimals, 6, "mock reserve asset decimals");
requireEqual(mockFeedDecimals, 8, "mock price feed decimals");
requireEqual(mockFeedPrice, 17_000_000_00n, "mock MXN/USDT0 price");
requireEqual(liquidityOperator, OPERATOR, "liquidity treasury sweep destination");
requireEqual(developmentOperator, OPERATOR, "development treasury sweep destination");

console.log(JSON.stringify({
  status: "verified_testnet_bootstrap",
  chainId,
  transactionHash,
  blockNumber: receipt.blockNumber.toString(),
  bootstrap,
  children,
  verified: {
    allContractsHaveCode: true,
    deploymentEventMatchesGetters: true,
    timelockDelaySeconds: timelockDelay.toString(),
    issuerRolesHandedToTimelock: true,
    guardianConfigured: true,
    issuanceEnabled: false,
    initialSupply: "0",
    treasurySweepsReturnToOperator: true,
  },
  note: "Testnet deployment verification only; this does not certify production readiness or independent custody.",
}, null, 2));
