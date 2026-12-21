import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import solc from "solc";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

if (!process.argv[2]) throw Error("Provide an output file path.");

const target = "src/launch/AjopProgressiveLaunchCoordinator.sol";
const read = name => canonicalSourceBytes(readFileSync(name)).toString("utf8");
const sources = { [target]: { content: read(target) } };
const settings = { evmVersion: "cancun", viaIR: true, optimizer: { enabled: true, runs: 200 },
  outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "metadata"] } } };
const input = { language: "Solidity", sources, settings };
function compile(data) {
  const out = JSON.parse(solc.compile(JSON.stringify(data), { import(name) {
    const allowed = /^(?:src\/|@openzeppelin\/contracts\/)[\w/.-]+\.sol$/.test(name) && !name.includes("..");
    if (!allowed) return { error: "Unexpected import" };
    try {
      const content = read(name.startsWith("src/") ? name : path.join("node_modules", name));
      sources[name] = { content };
      return { contents: content };
    } catch { return { error: "Missing import" }; }
  } }));
  const errors = (out.errors || []).filter(e => e.severity === "error");
  if (errors.length) throw Error(errors.map(e => e.formattedMessage).join("\n"));
  return out;
}
const initial = compile(input).contracts[target].AjopProgressiveLaunchCoordinator;
const used = new Set(Object.keys(JSON.parse(initial.metadata).sources));
const minimal = { ...input, sources: Object.fromEntries(Object.entries(sources).filter(([name]) => used.has(name))) };
const verified = compile(minimal).contracts[target].AjopProgressiveLaunchCoordinator;
if (initial.evm.bytecode.object !== verified.evm.bytecode.object) throw Error("Bytecode changed after source selection");
const version = solc.version().replace(/\.Emscripten\.clang$/, "");
writeFileSync(process.argv[2], JSON.stringify({ stdJsonInput: minimal, compilerVersion: version,
  contractIdentifier: target + ":AjopProgressiveLaunchCoordinator",
  creationTransactionHash: "0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf" }));
console.log(JSON.stringify({ compiler: version, sourceCount: Object.keys(minimal.sources).length, bytecodeBytes: verified.evm.bytecode.object.length / 2 }));
