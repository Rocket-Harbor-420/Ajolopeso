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
    settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 200 },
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
  if (!creationBytes || creationBytes > 49152 || runtimeBytes > 24576) throw new Error("Factory exceeds EVM bytecode size limits.");
  return { compiler: solc.version(), settings: input.settings, creationBytes, runtimeBytes, contract };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const artifact = compileAjopLaunch();
  fs.mkdirSync("out-solcjs/ajop-launch", { recursive: true });
  fs.writeFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", JSON.stringify(artifact, null, 2) + "\n");
  console.log(JSON.stringify({ compiler: artifact.compiler, creationBytes: artifact.creationBytes,
    runtimeBytes: artifact.runtimeBytes, broadcast: false }));
}
