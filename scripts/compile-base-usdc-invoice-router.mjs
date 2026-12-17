import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import solc from "solc";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

const root = process.cwd();
const sourcePath = "src/payments/BaseUsdcInvoiceRouter.sol";
const input = {
  language: "Solidity",
  sources: {
    [sourcePath]: { content: canonicalSourceBytes(await readFile(path.join(root, sourcePath))).toString("utf8") },
  },
  settings: {
    evmVersion: "cancun",
    optimizer: { enabled: true, runs: 200 },
    remappings: ["@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/"],
    outputSelection: {
      "*": {
        "": ["ast"],
        "*": [
          "abi",
          "evm.bytecode.object",
          "evm.deployedBytecode.object",
          "evm.deployedBytecode.immutableReferences",
        ],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input), {
  import(importPath) {
    try {
      return { contents: readFileSync(path.join(root, importPath), "utf8") };
    } catch {
      return { error: `Unable to resolve Solidity import: ${importPath}` };
    }
  },
}));

for (const diagnostic of output.errors ?? []) {
  if (diagnostic.severity === "error") console.error(diagnostic.formattedMessage);
  else if (diagnostic.severity === "warning") console.warn(diagnostic.formattedMessage);
}
if ((output.errors ?? []).some(({ severity }) => severity === "error")) process.exit(1);

const outputDirectory = path.join(root, "out-solcjs");
await mkdir(outputDirectory, { recursive: true });
const contract = output.contracts[sourcePath].BaseUsdcInvoiceRouter;
const immutableNames = {};
function collectImmutableNames(node) {
  if (!node || typeof node !== "object") return;
  if (node.nodeType === "VariableDeclaration" && node.stateVariable && node.mutability === "immutable") {
    immutableNames[String(node.id)] = node.name;
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(collectImmutableNames);
    else if (value && typeof value === "object") collectImmutableNames(value);
  }
}
collectImmutableNames(output.sources[sourcePath].ast);
await writeFile(path.join(outputDirectory, "BaseUsdcInvoiceRouter.json"), `${JSON.stringify(contract, null, 2)}\n`);
await writeFile(path.join(outputDirectory, "BaseUsdcInvoiceRouter-build.json"), `${JSON.stringify({
  solcVersion: solc.version(),
  settings: input.settings,
  immutableNames,
  immutableReferences: contract.evm.deployedBytecode.immutableReferences,
}, null, 2)}\n`);
console.log(`Compiled ${sourcePath} with solc ${solc.version()}.`);
