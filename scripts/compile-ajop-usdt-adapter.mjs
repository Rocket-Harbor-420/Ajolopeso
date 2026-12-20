import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

export function compileUsdtAdapter() {
  const source = "src/sales/BaseUsdtAjopSwapAdapter.sol";
  const read = file => canonicalSourceBytes(fs.readFileSync(file)).toString("utf8");
  const settings = { evmVersion: "cancun", viaIR: true, optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "evm.deployedBytecode.immutableReferences"] } } };
  const input = { language: "Solidity", sources: { [source]: { content: read(source) } }, settings };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (name.includes("..") || !/^(src\/[\w/.-]+\.sol|@openzeppelin\/contracts\/[\w/.-]+\.sol)$/.test(name)) return { error: "Unexpected import." };
    try { return { contents: read(name.startsWith("@") ? path.join("node_modules", name) : name) }; }
    catch { return { error: "Missing import." }; }
  } }));
  const errors = (output.errors || []).filter(e => e.severity === "error");
  if (errors.length) throw Error(errors.map(e => e.formattedMessage).join("\n"));
  const contract = output.contracts[source].BaseUsdtAjopSwapAdapter;
  const creationBytes = contract.evm.bytecode.object.length / 2;
  const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
  if (!creationBytes || creationBytes > 49152 || runtimeBytes > 24576) throw Error("Invalid adapter bytecode size.");
  return { compiler: solc.version(), settings, creationBytes, runtimeBytes, contract };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const artifact = compileUsdtAdapter();
  fs.mkdirSync("out-solcjs/ajop-launch", { recursive: true });
  fs.writeFileSync("out-solcjs/ajop-launch/BaseUsdtAjopSwapAdapter.json", JSON.stringify(artifact, null, 2) + "\n");
  console.log(JSON.stringify({ compiler: artifact.compiler, creationBytes: artifact.creationBytes,
    runtimeBytes: artifact.runtimeBytes, broadcast: false }));
}
