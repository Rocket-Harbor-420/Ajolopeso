import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createPublicClient, encodeDeployData, getAddress, getContractAddress, http } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const rpcUrl = (process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc").trim();
const rpcEndpoint = new URL(rpcUrl);
if (rpcEndpoint.protocol !== "https:" || rpcEndpoint.username || rpcEndpoint.password) {
  throw new Error("ARBITRUM_SEPOLIA_RPC_URL must be an HTTPS URL without embedded credentials.");
}
const outputPath = path.resolve(root, "..", "secrets", "ajolopeso-ledger-session", "bootstrap-transaction.json");
const operator = getAddress("0x556cA364EA9512fca9E501349630EfF15f16B9a9");
const guardian = getAddress("0x1C4A9C99a076F8220529DEf180b3C128d1538584");
const chainId = 421614;

const localFoundryPath = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, "AjolopesoFoundry", "bin", "forge.exe")
  : null;
const forgeCommand = localFoundryPath && existsSync(localFoundryPath) ? localFoundryPath : "forge";
const build = spawnSync(forgeCommand, ["build"], { cwd: root, encoding: "utf8" });
if (build.error || build.status !== 0) {
  const detail = build.stderr?.trim() || build.error?.message || "Foundry build failed.";
  throw new Error(`Could not build the exact deployment artifact with Foundry: ${detail}`);
}

const artifactPath = path.join(root, "out", "ArbitrumSepoliaBootstrap.sol", "ArbitrumSepoliaBootstrap.json");
const compiled = JSON.parse(await readFile(artifactPath, "utf8"));
if (!compiled?.abi || !compiled?.bytecode?.object) {
  throw new Error("Foundry ArbitrumSepoliaBootstrap artifact is missing or incomplete.");
}

const bytecodeObject = compiled.bytecode.object.startsWith("0x")
  ? compiled.bytecode.object.slice(2)
  : compiled.bytecode.object;
const creationCode = `0x${bytecodeObject}`;
const data = encodeDeployData({ abi: compiled.abi, bytecode: creationCode, args: [guardian] });
const initcodeBytes = (data.length - 2) / 2;
if (initcodeBytes > 49_152) throw new Error(`Initcode exceeds the EIP-3860 limit: ${initcodeBytes} bytes`);

const client = createPublicClient({ chain: arbitrumSepolia, transport: http(rpcUrl) });
const [observedChainId, block, balance, nonce, gas, gasPrice] = await Promise.all([
  client.getChainId(),
  client.getBlock({ blockTag: "latest" }),
  client.getBalance({ address: operator }),
  client.getTransactionCount({ address: operator }),
  client.estimateGas({ account: operator, data }),
  client.getGasPrice(),
]);

if (observedChainId !== chainId) throw new Error(`Wrong RPC chain: expected ${chainId}, received ${observedChainId}`);
if (gas > 32_000_000n) throw new Error(`Gas estimate exceeds the observed Arbitrum Sepolia block limit: ${gas}`);

const baseFeePerGas = block.baseFeePerGas ?? gasPrice;
const maxPriorityFeePerGas = 1n;
const maxFeePerGas = baseFeePerGas * 2n + maxPriorityFeePerGas;
const gasLimit = (gas * 120n) / 100n;
if (gasLimit > 32_000_000n) throw new Error(`Gas limit plus margin exceeds Arbitrum Sepolia block limit: ${gasLimit}`);
const maximumCost = gasLimit * maxFeePerGas;
const affordable = balance >= maximumCost;
const predictedBootstrap = getContractAddress({ from: operator, nonce });
const predictedChildren = {
  governance_timelock: getContractAddress({ from: predictedBootstrap, nonce: 1n }),
  liquidity_treasury: getContractAddress({ from: predictedBootstrap, nonce: 2n }),
  development_treasury: getContractAddress({ from: predictedBootstrap, nonce: 3n }),
  mock_usdt0: getContractAddress({ from: predictedBootstrap, nonce: 4n }),
  mock_feed: getContractAddress({ from: predictedBootstrap, nonce: 5n }),
  ajop: getContractAddress({ from: predictedBootstrap, nonce: 6n }),
  axo: getContractAddress({ from: predictedBootstrap, nonce: 7n }),
  vesting: getContractAddress({ from: predictedBootstrap, nonce: 8n }),
  reserve: getContractAddress({ from: predictedBootstrap, nonce: 9n }),
};
const transaction = {
  from: operator,
  to: null,
  value: "0x0",
  data,
  nonce,
  chainId,
  type: "0x2",
  gas: `0x${gasLimit.toString(16)}`,
  maxFeePerGas: `0x${maxFeePerGas.toString(16)}`,
  maxPriorityFeePerGas: `0x${maxPriorityFeePerGas.toString(16)}`,
};

const result = {
  created_utc: new Date().toISOString(),
  status: affordable ? "unsigned_ready_for_operator_review" : "unsigned_funding_insufficient_for_estimated_fee",
  classification: "Arbitrum Sepolia testnet only; no production use; test ETH has zero economic value",
  chain: { name: "Arbitrum Sepolia", chain_id: chainId, rpc: rpcUrl, observed_block: block.number.toString() },
  operator: { address: operator, balance_wei: balance.toString(), nonce },
  roles: {
    guardian: { address: guardian, origin: "Ledger Ethereum 2 derived account", same_device_as_operator: true, independent_custody: false, scope: "testnet demo only" },
    liquidity_treasury: { kind: "operator-controlled testnet contract", destination_for_sweep: operator },
    development_treasury: { kind: "operator-controlled testnet contract", destination_for_sweep: operator },
  },
  predicted_create_addresses: { bootstrap: predictedBootstrap, children: predictedChildren, note: "CREATE-address predictions depend on the operator nonce remaining unchanged and the constructor retaining this exact internal CREATE order." },
  demo_parameters: { ajop_max_supply: "1000 AJOP", axo_max_supply: "10000 AXO", maximum_price_age_seconds: 86400, issuance_enabled: false },
  estimate: {
    gas_estimate: gas.toString(),
    gas_limit_with_20_percent_margin: gasLimit.toString(),
    base_fee_per_gas_wei: baseFeePerGas.toString(),
    max_fee_per_gas_wei: maxFeePerGas.toString(),
    max_priority_fee_per_gas_wei: maxPriorityFeePerGas.toString(),
    maximum_cost_wei: maximumCost.toString(),
    maximum_cost_eth: `${Number(maximumCost) / 1e18}`,
    affordable_at_observed_balance: affordable,
    maximum_cost_is_testnet_gas_not_project_revenue: true,
  },
  artifacts: {
    initcode_bytes: initcodeBytes,
    initcode_sha256: createHash("sha256").update(Buffer.from(data.slice(2), "hex")).digest("hex"),
    source: "ajolopeso-core/script/ArbitrumSepoliaBootstrap.sol",
    compiler: "Foundry build; solc 0.8.37; optimizer enabled, 200 runs; EVM Cancun",
  },
  transaction,
  approval: {
    signed: false,
    broadcast: false,
    persistent_signing_authority: false,
    authorization_model: "direct_eoa_transaction_signature_only",
    scope: "one Arbitrum Sepolia CREATE deployment; no future agent signing authority",
    agent_session_key_created: false,
    instruction: "Operator must review this exact CREATE transaction and verify the displayed guardian address on the Ledger device before signing. This payload does not delegate signing authority or create a session key.",
  },
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 });
console.log(JSON.stringify({ outputPath, status: result.status, observedBlock: result.chain.observed_block, balanceWei: result.operator.balance_wei, nonce, gasEstimate: result.estimate.gas_estimate, gasLimit: result.estimate.gas_limit_with_20_percent_margin, maximumCostWei: result.estimate.maximum_cost_wei, affordable, initcodeBytes, predictedCreateAddresses: result.predicted_create_addresses }, null, 2));
