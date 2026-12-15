import fs from "node:fs";
import path from "node:path";
import solc from "solc";

const source = "src/launch/AjopLaunchFactory.sol";
const input = {
  language: "Solidity",
  sources: { [source]: { content: fs.readFileSync(source, "utf8") } },
  settings: {
    evmVersion: "cancun",
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  },
};
const output = JSON.parse(solc.compile(JSON.stringify(input), {
  import(name) {
    try {
      return { contents: fs.readFileSync(name.startsWith("@") ? path.join("node_modules", name) : name, "utf8") };
    } catch {
      return { error: "Cannot resolve " + name };
    }
  },
}));
const errors = (output.errors || []).filter((item) => item.severity === "error");
if (errors.length) {
  for (const error of errors) console.error(error.formattedMessage);
  process.exit(1);
}
const contract = output.contracts[source].AjopLaunchFactory;
const creationBytes = contract.evm.bytecode.object.length / 2;
const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
if (!creationBytes || creationBytes > 49152 || runtimeBytes > 24576) {
  throw new Error("Factory exceeds EVM bytecode size limits.");
}
fs.mkdirSync("out-solcjs/ajop-launch", { recursive: true });
fs.writeFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", JSON.stringify({
  compiler: solc.version(), settings: input.settings, creationBytes, runtimeBytes, contract,
}, null, 2) + "\n");
console.log(JSON.stringify({ compiler: solc.version(), creationBytes, runtimeBytes, broadcast: false }));
