import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

// Recompile the entire factory dependency graph using canonical source bytes.
export function compileAjopLaunch() {
  const source = "src/launch/AjopLaunchFactory.sol";
  const readSource = name => canonicalSourceBytes(fs.readFileSync(name)).toString("utf8");
  const input = { language: "Solidity", sources: { [source]: { content: readSource(source) } },
    settings: { evmVersion: "cancun", viaIR: true, optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "evm.deployedBytecode.immutableReferences"] } } } };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (name.includes("..") || !/^(src\/[\w/.-]+\.sol|@openzeppelin\/contracts\/[\w/.-]+\.sol)$/.test(name)) {
      return { error: "Unexpected import." };
    }
    try { return { contents: readSource(name.startsWith("@") ? path.join("node_modules", name) : name) }; }
    catch { return { error: "Missing import." }; }
  } }));
  const errors = (output.errors || []).filter(item => item.severity === "error");
  if (errors.length) throw new Error(errors.map(item => item.formattedMessage).join("\n"));
  const contract = output.contracts[source].AjopLaunchFactory;
  const creationBytes = contract.evm.bytecode.object.length / 2;
  const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
  if (!creationBytes || creationBytes > 49152 || runtimeBytes > 24576) throw new Error("Factory size exceeds EVM limits: " + creationBytes + "/" + runtimeBytes);
  const components = {
    liquidity: output.contracts["src/launch/AjopLiquidityManager.sol"].AjopLiquidityManager,
    budget: output.contracts["src/launch/AjopBudgetVault.sol"].AjopBudgetVault,
  };
  for (const [name, item] of Object.entries(components)) {
    if (!item.evm.bytecode.object.length || item.evm.bytecode.object.length / 2 > 49152 ||
        item.evm.deployedBytecode.object.length / 2 > 24576) throw Error("Invalid component size: " + name);
  }
  return { compiler: solc.version(), settings: input.settings, creationBytes, runtimeBytes, contract, components };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const artifact = compileAjopLaunch();
  fs.mkdirSync("out-solcjs/ajop-launch", { recursive: true });
  fs.writeFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", JSON.stringify(artifact, null, 2) + "\n");
  fs.writeFileSync("out-solcjs/ajop-launch/AjopLaunchComponents.json", JSON.stringify(artifact.components, null, 2) + "\n");
  console.log(JSON.stringify({ compiler: artifact.compiler, creationBytes: artifact.creationBytes,
    runtimeBytes: artifact.runtimeBytes, broadcast: false }));
}
