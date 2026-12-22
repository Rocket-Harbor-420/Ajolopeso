import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import solc from "solc";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

const [kind, output] = process.argv.slice(2);
if (!["token", "coordinator"].includes(kind) || !output) throw Error("Provide token or coordinator and an output path.");
const targets = {
  token: ["src/tokens/AjolopesoProgressive.sol", "AjolopesoProgressive", "0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60"],
  coordinator: ["src/launch/AjopDirectLaunchCoordinator.sol", "AjopDirectLaunchCoordinator", "0xd98c959b96c4bd66389648661003fc21d177af0c13ecabd5c73954de6f137431"]
};
const [target, name, creationTransactionHash] = targets[kind];
const read = name => canonicalSourceBytes(readFileSync(name)).toString("utf8");
const root = "src/launch/AjopDirectLaunchCoordinator.sol";
const sources = { [root]: { content: read(root) } };
const settings = { evmVersion: "cancun", viaIR: true, optimizer: { enabled: true, runs: 200 },
  outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "metadata"] } } };
function compile(input) {
  const out = JSON.parse(solc.compile(JSON.stringify(input), { import(file) {
    if (file.includes("..") || !/^(src\/[\w/.-]+\.sol|@openzeppelin\/contracts\/[\w/.-]+\.sol)$/.test(file)) return { error: "Unexpected import" };
    try {
      const content = read(file.startsWith("@") ? path.join("node_modules", file) : file);
      sources[file] = { content };
      return { contents: content };
    } catch { return { error: "Missing import" }; }
  } }));
  const errors = (out.errors ?? []).filter(e => e.severity === "error");
  if (errors.length) throw Error(errors.map(e => e.formattedMessage).join("\n"));
  return out;
}
const input = { language: "Solidity", sources, settings };
const original = compile(input).contracts[target][name];
const used = new Set(Object.keys(JSON.parse(original.metadata).sources));
const minimal = { ...input, sources: Object.fromEntries(Object.entries(sources).filter(([file]) => used.has(file))) };
const rebuilt = compile(minimal).contracts[target][name];
if (original.evm.bytecode.object !== rebuilt.evm.bytecode.object) throw Error("Bytecode changed after source selection");
writeFileSync(output, JSON.stringify({ stdJsonInput: minimal, compilerVersion: solc.version().replace(/\.Emscripten\.clang$/, ""),
  contractIdentifier: target + ":" + name, creationTransactionHash }));
console.log(JSON.stringify({ kind, sources: Object.keys(minimal.sources).length }));
