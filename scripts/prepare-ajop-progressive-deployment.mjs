import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import solc from "solc";
import { encodeDeployData, encodeFunctionData, getAddress, getContractAddress, keccak256, zeroAddress } from "viem";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

const sources = {
  coordinator: ["src/launch/AjopProgressiveLaunchCoordinator.sol", "AjopProgressiveLaunchCoordinator"],
  tokenDeployer: ["src/launch/AjopProgressiveLaunchCoordinator.sol", "AjopProgressiveTokenDeployer"],
  token: ["src/tokens/AjolopesoProgressive.sol", "AjolopesoProgressive"],
  teamVault: ["src/vesting/AjopTeamDistributionVault.sol", "AjopTeamDistributionVault"],
  liquidity: ["src/launch/AjopLiquidityManager.sol", "AjopLiquidityManager"],
  budget: ["src/launch/AjopStakedBudgetVault.sol", "AjopStakedBudgetVault"],
  proceeds: ["src/launch/AjopUsdcProceedsVault.sol", "AjopUsdcProceedsVault"],
  sale: ["src/sales/BaseUsdcAjopProgressiveSale.sol", "BaseUsdcAjopProgressiveSale"],
};

export function compileProgressive() {
  const read = name => canonicalSourceBytes(readFileSync(name)).toString("utf8");
  const input = { language: "Solidity", sources: Object.fromEntries(Object.values(sources).map(([file]) => [file, { content: read(file) }])),
      settings: { evmVersion: "cancun", viaIR: true, optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "": ["ast"], "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "evm.deployedBytecode.immutableReferences"] } } } };
  const result = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (!/^@openzeppelin\/contracts\/[\w/.-]+\.sol$/.test(name) || name.includes("..")) return { error: "Unexpected import" };
    try { return { contents: read(path.join("node_modules", name)) }; } catch { return { error: "Missing import" }; }
  } }));
  const errors = (result.errors || []).filter(e => e.severity === "error");
  if (errors.length) throw Error(errors.map(e => e.formattedMessage).join("\n"));
  const contracts = Object.fromEntries(Object.entries(sources).map(([key, [file, name]]) => {
    const contract = result.contracts[file][name];
    const creationBytes = contract.evm.bytecode.object.length / 2;
    const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
    if (!creationBytes || creationBytes > 49152 || runtimeBytes > 24576) throw Error(`Invalid bytecode size for ${key}`);
    return [key, contract];
  }));
  const immutableNames = {};
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.nodeType === "VariableDeclaration" && node.mutability === "immutable") immutableNames[node.id] = node.name;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  for (const source of Object.values(result.sources ?? {})) visit(source.ast);
  return { compiler: solc.version(), settings: input.settings, contracts, immutableNames };
}

// Pure planning only. No RPC, wallet, signing, funding, or broadcasting.
export function prepareProgressivePlan(config, artifact) {
  const fields = ["deployer", "operatorRecipient", "teamBeneficiary", "lpRecipient", "saleOwner", "nonce", "ajopPerUsdc", "votingSeconds", "executionDelaySeconds", "quorumBps"];
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      Object.keys(config).some(key => !fields.includes(key))) throw Error("Unexpected deployment configuration field.");
  const address = value => {
    const parsed = getAddress(value);
    if (parsed === zeroAddress) throw Error("Nonzero public addresses are required.");
    return parsed;
  };
  const integer = (value, label, max) => {
    if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) throw Error(`Invalid ${label}.`);
    const n = BigInt(value);
    if (n > max) throw Error(`Invalid ${label}.`);
    return n;
  };
  const deployer = address(config.deployer), operatorRecipient = address(config.operatorRecipient), teamBeneficiary = address(config.teamBeneficiary);
  const lpRecipient = address(config.lpRecipient), saleOwner = address(config.saleOwner);
  const nonce = integer(config.nonce, "nonce", BigInt(Number.MAX_SAFE_INTEGER) - 7n);
  const rate = integer(config.ajopPerUsdc, "rate", 10n ** 18n);
  // The current liquidity manager explicitly assumes 100 AJOP per USDC.
  if (rate !== 100n) throw Error("Current liquidity manager requires 100 AJOP per USDC.");
  const voting = integer(config.votingSeconds, "voting duration", 365n * 86400n);
  const delay = integer(config.executionDelaySeconds, "execution delay", 365n * 86400n);
  const quorum = integer(config.quorumBps, "quorum", 10000n);
  if (!voting || !delay || !quorum || voting + delay + 30n * 86400n >= 365n * 86400n) throw Error("Invalid governance parameters.");
  const order = ["token", "liquidity", "budget", "proceeds", "sale"];
  const addresses = Object.fromEntries(order.map((key, i) => [key, getContractAddress({ from: deployer, nonce: nonce + BigInt(i) })]));
  if ([deployer, operatorRecipient, teamBeneficiary, lpRecipient, saleOwner].some(role => Object.values(addresses).includes(role))) {
    throw Error("A control role cannot be a predicted deployment address.");
  }
  const args = { token: [operatorRecipient, teamBeneficiary, deployer], liquidity: [deployer, lpRecipient],
    budget: [addresses.token, rate, voting, delay, Number(quorum)], proceeds: [addresses.liquidity, addresses.budget],
    sale: [addresses.token, addresses.proceeds, saleOwner, rate] };
  const transactions = order.map((key, i) => {
    const contract = artifact.contracts[key];
    const data = encodeDeployData({ abi: contract.abi, bytecode: "0x" + contract.evm.bytecode.object, args: args[key] });
    return { action: `deploy:${key}`, predictedAddress: addresses[key], dataKeccak256: keccak256(data),
      transaction: { chainId: "0x2105", from: deployer, nonce: "0x" + (nonce + BigInt(i)).toString(16), value: "0x0", data } };
  });
  const bindings = [
    ["token", "bindSale", [addresses.sale]],
    ["liquidity", "bind", [addresses.token, addresses.proceeds]],
    ["proceeds", "bindSale", [addresses.sale]],
  ].map(([key, functionName, args], i) => ({ action: `${key}:${functionName}`, transaction: {
    chainId: "0x2105", from: deployer, to: addresses[key], nonce: "0x" + (nonce + 5n + BigInt(i)).toString(16),
    value: "0x0", data: encodeFunctionData({ abi: artifact.contracts[key].abi, functionName, args }),
  } }));
  return { kind: "unsigned-progressive-deployment-scenario", chainId: 8453, compiler: artifact.compiler,
    addresses, roles: { deployer, operatorRecipient, teamBeneficiary, lpRecipient, saleOwner },
    assumptions: { ajopPerUsdc: rate.toString(), votingSeconds: voting.toString(), executionDelaySeconds: delay.toString(), quorumBps: quorum.toString() },
    transactions: [...transactions, ...bindings], signed: false, broadcast: false, authorized: false,
    remaining: ["Verify live nonce, bytecode, roles, gas and balances before each signature.",
      "Fund liquidity with separately approved AJOP inventory.", "Sale remains paused until owner explicitly activates it.",
      "No gas quote, funding, signature, verification or activation is included."] };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw Error("Provide a JSON file of public deployment scenario parameters.");
  const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(prepareProgressivePlan(config, compileProgressive()), null, 2));
}
