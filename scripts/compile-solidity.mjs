import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import solc from "solc";

const root = process.cwd();
const sourcePaths = [
  "src/Ajolopeso.sol",
  "src/AjolopesoReserve.sol",
  "src/MxnPerReserveAssetFeedAdapter.sol",
  "src/Axolote.sol",
  "src/AxoloteVesting.sol",
  "script/DeployAjolopeso.s.sol",
  "script/ArbitrumSepoliaBootstrap.sol",
  "test/Ajolopeso.t.sol",
];
const sources = Object.fromEntries(await Promise.all(sourcePaths.map(async (sourcePath) => [
  sourcePath,
  { content: await readFile(path.join(root, sourcePath), "utf8") },
])));

const input = {
  language: "Solidity",
  sources,
  settings: {
    evmVersion: "cancun",
    optimizer: { enabled: true, runs: 200 },
    remappings: ["@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/"],
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input), {
  import(importPath) {
    const resolved = path.join(root, importPath);
    try {
      return { contents: readFileSync(resolved, "utf8") };
    } catch {
      return { error: `Unable to resolve Solidity import: ${importPath}` };
    }
  },
}));

for (const diagnostic of output.errors ?? []) {
  if (diagnostic.severity === "error") console.error(diagnostic.formattedMessage);
}
if ((output.errors ?? []).some((diagnostic) => diagnostic.severity === "error")) process.exit(1);

const outputDirectory = path.join(root, "out-solcjs");
await mkdir(outputDirectory, { recursive: true });
await writeFile(path.join(outputDirectory, "solc-output.json"), `${JSON.stringify(output, null, 2)}\n`);
console.log(`Compiled ${sourcePaths.length} Solidity source files with solc ${solc.version()}.`);
