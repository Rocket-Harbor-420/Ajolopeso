import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";

// Compile the new candidate without signing or contacting a network.
export function compileDirect() {
  const source = "src/launch/AjopDirectLaunchCoordinator.sol";
  const read = name => fs.readFileSync(name, "utf8").replace(/\r\n/g, "\n");
  const settings = {
    evmVersion: "cancun", viaIR: true, optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "": ["ast"], "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "evm.deployedBytecode.immutableReferences"] } }
  };
  const input = { language: "Solidity", sources: { [source]: { content: read(source) } }, settings };
  const result = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (name.includes("..") || !/^(src\/[\w/.-]+\.sol|@openzeppelin\/contracts\/[\w/.-]+\.sol)$/.test(name)) {
      return { error: "Unexpected import" };
    }
    try { return { contents: read(name.startsWith("@") ? path.join("node_modules", name) : name) }; }
    catch { return { error: "Missing import" }; }
  } }));
  const errors = (result.errors ?? []).filter(e => e.severity === "error");
  if (errors.length) throw Error(errors.map(e => e.formattedMessage).join("\n"));
  const targets = {
    coordinator: [source, "AjopDirectLaunchCoordinator"],
    tokenDeployer: ["src/launch/AjopProgressiveLaunchCoordinator.sol", "AjopProgressiveTokenDeployer"],
    token: ["src/tokens/AjolopesoProgressive.sol", "AjolopesoProgressive"],
    teamVault: ["src/vesting/AjopTeamDistributionVault.sol", "AjopTeamDistributionVault"],
    sale: ["src/sales/BaseUsdcAjopProgressiveSale.sol", "BaseUsdcAjopProgressiveSale"],
    proceeds: ["src/launch/AjopDirectProceedsVault.sol", "AjopDirectProceedsVault"],
    budget: ["src/launch/AjopStakedBudgetVault.sol", "AjopStakedBudgetVault"]
  };
  const contracts = {};
  const sizes = {};
  for (const [key, [file, name]] of Object.entries(targets)) {
    const contract = result.contracts[file][name];
    const creationBytes = contract.evm.bytecode.object.length / 2;
    const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
    if (!creationBytes || !runtimeBytes || creationBytes > 49152 || runtimeBytes > 24576) {
      throw Error(`Invalid EVM size for ${key}: ${creationBytes}/${runtimeBytes}`);
    }
    contracts[key] = contract;
    sizes[key] = { creationBytes, runtimeBytes };
  }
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
  return { compiler: solc.version(), settings, sizes, contracts, immutableNames, broadcast: false };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const artifact = compileDirect();
  if (process.argv.includes("--write")) {
    const directory = "out-solcjs/ajop-direct";
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "AjopDirectArtifacts.json"), JSON.stringify(artifact, null, 2) + "\n");
  }
  console.log(JSON.stringify({ compiler: artifact.compiler, sizes: artifact.sizes, broadcast: false }, null, 2));
}
