import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeDeployData, getContractAddress, keccak256, toHex } from "viem";
import { readFileSync } from "node:fs";
import solc from "solc";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";
import { estimateBaseUsdcRouterDeployment } from "./estimate-base-usdc-invoice-router-deploy.mjs";

// Verify that the artifact used by the estimator is reproducible from the current source.
export function verifyRouterArtifact(source, artifact) {
  const sourcePath = "src/payments/BaseUsdcInvoiceRouter.sol";
  const input = { language: "Solidity", sources: { [sourcePath]: { content: canonicalSourceBytes(source).toString("utf8") } },
    settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 200 },
      remappings: ["@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/"],
      outputSelection: { "*": { "": ["ast"], "*": ["abi", "evm.bytecode.object",
        "evm.deployedBytecode.object", "evm.deployedBytecode.immutableReferences"] } } } };
  const result = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (!/^node_modules\/@openzeppelin\/contracts\/[\w/.-]+\.sol$/.test(name) || name.includes("..")) {
      return { error: "Unexpected import." };
    }
    try { return { contents: readFileSync(name, "utf8") }; }
    catch { return { error: "Missing import." }; }
  } }));
  const compiled = result.contracts?.[sourcePath]?.BaseUsdcInvoiceRouter;
  const routerAst = result.sources?.[sourcePath]?.ast?.nodes?.find(
    node => node.nodeType === "ContractDefinition" && node.name === "BaseUsdcInvoiceRouter"
  );
  const immutables = routerAst?.nodes?.filter(
    node => node.nodeType === "VariableDeclaration" && node.stateVariable && node.mutability === "immutable"
  ).map(node => node.name);
  if (JSON.stringify(immutables) !== JSON.stringify(["treasury"])) {
    throw new Error("Router immutable layout changed. Review runtime verification before deployment.");
  }
  if (!compiled || JSON.stringify(compiled.abi) !== JSON.stringify(artifact.abi) ||
      compiled.evm.bytecode.object !== artifact.evm?.bytecode?.object ||
      compiled.evm.deployedBytecode.object !== artifact.evm?.deployedBytecode?.object ||
      JSON.stringify(compiled.evm.deployedBytecode.immutableReferences) !== JSON.stringify(artifact.evm?.deployedBytecode?.immutableReferences)) {
    throw new Error("Router artifact does not match a fresh compilation of the current source.");
  }
  return solc.version();
}

// Produces an unsigned, non-broadcast draft.
export function buildHandoff({ quote, artifact, nonce, sourceSha256, codeAtPredicted }) {
  if (!Number.isSafeInteger(nonce) || nonce < 0) throw new Error("Invalid nonce.");
  if (codeAtPredicted !== "0x") throw new Error("Predicted address already contains code.");
  const data = encodeDeployData({ abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`,
    args: [quote.treasury, quote.invoiceManager] });
  if (keccak256(data) !== quote.constructorDataKeccak) throw new Error("Creation data differs from quote.");
  if (quote.chainId !== 8453) throw new Error("Expected Base Mainnet.");
  const predictedAddress = getContractAddress({ from: quote.deployer, nonce: BigInt(nonce) });
  return {
    kind: "unsigned-deployment-draft", authorization: false, broadcast: false,
    warning: "Roles and budget require operator approval. Recompile, refresh the quote and verify Ledger display before signing.",
    sourceSha256, predictedAddress, quote,
    transaction: { type: "eip1559", chainId: 8453, from: quote.deployer, nonce,
      gas: toHex(BigInt(quote.gasLimitWithBuffer)), maxFeePerGas: toHex(BigInt(quote.maxFeePerGasWei)),
      maxPriorityFeePerGas: toHex(BigInt(quote.priorityFeePerGasWei)), value: "0x0", data },
  };
}

async function readRpc(url, method, params) {
  const allowed = new Set(["eth_getTransactionCount", "eth_getCode"]);
  if (!allowed.has(method)) throw new Error("RPC method is not read-only.");
  let response;
  try {
    response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), redirect: "error",
      cache: "no-store", signal: AbortSignal.timeout(10000) });
  } catch { throw new Error(`RPC failed: ${method}.`); }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.error || !Object.hasOwn(payload, "result")) throw new Error(`RPC failed: ${method}.`);
  return payload.result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
  const url = process.env.BASE_MAINNET_RPC_URL;
  if (!url || !process.argv.includes("--draft")) throw new Error("Set BASE_MAINNET_RPC_URL and pass --draft with explicit role addresses.");
  const quote = await estimateBaseUsdcRouterDeployment({ rpcUrl: url, deployer: arg("deployer"),
    treasury: arg("treasury"), invoiceManager: arg("manager") });
  const block = toHex(BigInt(quote.blockNumber));
  const [atBlock, pending] = await Promise.all([
    readRpc(url, "eth_getTransactionCount", [quote.deployer, block]),
    readRpc(url, "eth_getTransactionCount", [quote.deployer, "pending"]),
  ]);
  if (!/^0x[0-9a-f]+$/i.test(atBlock) || !/^0x[0-9a-f]+$/i.test(pending) || atBlock !== pending) {
    throw new Error("Pending nonce differs from quoted block; refresh after pending transactions settle.");
  }
  const nonce = Number(BigInt(atBlock));
  if (!Number.isSafeInteger(nonce)) throw new Error("Nonce exceeds safe integer range.");
  const predicted = getContractAddress({ from: quote.deployer, nonce: BigInt(nonce) });
  const code = await readRpc(url, "eth_getCode", [predicted, block]);
  const artifact = JSON.parse(await readFile("out-solcjs/BaseUsdcInvoiceRouter.json", "utf8"));
  const source = await readFile("src/payments/BaseUsdcInvoiceRouter.sol");
  const compilerVersion = verifyRouterArtifact(source, artifact);
  const handoff = buildHandoff({ quote, artifact, nonce, codeAtPredicted: code,
    sourceSha256: createHash("sha256").update(canonicalSourceBytes(source)).digest("hex") });
  handoff.compilerVersion = compilerVersion;
  console.log(JSON.stringify(handoff, null, 2));
}
