import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decodeFunctionResult, encodeDeployData, encodeFunctionData, getAddress, getContractAddress, isAddress, keccak256 } from "viem";
import { compileProgressive } from "./prepare-ajop-progressive-deployment.mjs";

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
function address(value) {
  if (typeof value !== "string" || !isAddress(value) || /^0x0{40}$/i.test(value)) throw Error("invalid_address");
  return getAddress(value);
}
function quantity(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw Error("invalid_rpc_quantity");
  return BigInt(value);
}

// Patch only compiler-reported immutable slots. Unknown or overlapping slots fail closed.
export function expectedCoordinatorRuntime(contract, names, values) {
  const deployed = contract?.evm?.deployedBytecode;
  if (!/^(?:[0-9a-f]{2})+$/i.test(deployed?.object ?? "")) throw Error("invalid_runtime_artifact");
  const bytes = Buffer.from(deployed.object, "hex"), used = new Set(), seen = new Set();
  for (const [id, refs] of Object.entries(deployed.immutableReferences ?? {})) {
    const name = names[id];
    if (!name || !Object.hasOwn(values, name) || !Array.isArray(refs) || !refs.length) throw Error("unknown_immutable");
    const word = Buffer.from(address(values[name]).slice(2).toLowerCase().padStart(64, "0"), "hex");
    seen.add(name);
    for (const { start, length } of refs) {
      if (!Number.isSafeInteger(start) || start < 0 || length !== 32 || start + length > bytes.length ||
          bytes.subarray(start, start + length).some(v => v !== 0) ||
          Array.from({ length }, (_, i) => start + i).some(i => used.has(i))) throw Error("invalid_immutable_reference");
      for (let i = start; i < start + length; i++) used.add(i);
      word.copy(bytes, start);
    }
  }
  if (seen.size !== Object.keys(values).length) throw Error("missing_immutable");
  return "0x" + bytes.toString("hex");
}

// Verify a finalized coordinator creation and its child against freshly compiled code.
export async function verifyCoordinatorDeployment(artifact, config, urls, fetchImpl = fetch) {
  const operator = address(config.operator), deployer = address(config.deployer);
  if (!/^0x[0-9a-f]{64}$/i.test(config.transactionHash ?? "")) throw Error("invalid_transaction_hash");
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(v => {
    try { const u = new URL(v); return u.protocol !== "https:" || !!(u.username || u.password || u.hash); } catch { return true; }
  }) || new Set(urls.map(v => new URL(v).origin)).size !== 2) throw Error("two_https_origins_required");
  const creation = encodeDeployData({ abi: artifact.contracts.coordinator.abi,
    bytecode: "0x" + artifact.contracts.coordinator.evm.bytecode.object, args: [operator] });
  const allowed = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getTransactionReceipt", "eth_getTransactionByHash", "eth_getCode", "eth_call"]);
  let id = 0;
  async function rpc(url, method, params) {
    if (!allowed.has(method)) throw Error("rpc_method_denied");
    const requestId = ++id;
    try {
      const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, redirect: "error", cache: "no-store",
        body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }), signal: AbortSignal.timeout(15000) });
      const body = await response.json();
      if (!response.ok || body.id !== requestId || body.error || !Object.hasOwn(body, "result")) throw Error();
      return body.result;
    } catch { throw Error("rpc_failed_" + method); }
  }
  const heads = await Promise.all(urls.map(async url => {
    const [chain, head] = await Promise.all([rpc(url, "eth_chainId", []), rpc(url, "eth_getBlockByNumber", ["finalized", false])]);
    if (quantity(chain) !== 8453n || !head) throw Error("base_finality_required");
    return quantity(head.number);
  }));
  const height = heads[0] < heads[1] ? heads[0] : heads[1], block = "0x" + height.toString(16);
  const results = await Promise.all(urls.map(async url => {
    const [head, tx, receipt] = await Promise.all([rpc(url, "eth_getBlockByNumber", [block, false]),
      rpc(url, "eth_getTransactionByHash", [config.transactionHash]), rpc(url, "eth_getTransactionReceipt", [config.transactionHash])]);
    if (!/^0x[0-9a-f]{64}$/i.test(head?.hash ?? "") || quantity(head.number) !== height || !tx || !receipt ||
        !same(tx.hash, config.transactionHash) || !same(receipt.transactionHash, config.transactionHash) ||
        !same(tx.from, deployer) || tx.to !== null || !same(tx.input, creation) || receipt.status !== "0x1" ||
        quantity(receipt.blockNumber) > height || !same(tx.blockHash, receipt.blockHash)) throw Error("invalid_coordinator_creation");
    const creationBlock = await rpc(url, "eth_getBlockByNumber", [receipt.blockNumber, false]);
    if (!same(creationBlock?.hash, receipt.blockHash)) throw Error("creation_block_mismatch");
    const coordinator = getContractAddress({ from: deployer, nonce: quantity(tx.nonce) });
    if (!same(receipt.contractAddress, coordinator)) throw Error("coordinator_address_mismatch");
    const tokenDeployer = getContractAddress({ from: coordinator, nonce: 1n });
    const expected = [expectedCoordinatorRuntime(artifact.contracts.coordinator, artifact.immutableNames, { operator, tokenDeployer }),
      expectedCoordinatorRuntime(artifact.contracts.tokenDeployer, artifact.immutableNames, { coordinator })];
    const targets = [coordinator, tokenDeployer];
    const hashes = [];
    for (let i = 0; i < targets.length; i++) {
      const code = await rpc(url, "eth_getCode", [targets[i], block]);
      if (!same(code, expected[i])) throw Error("runtime_mismatch");
      hashes.push(keccak256(code));
    }
    for (const [target, contract, name, value] of [[coordinator, artifact.contracts.coordinator, "operator", operator],
      [coordinator, artifact.contracts.coordinator, "tokenDeployer", tokenDeployer],
      [tokenDeployer, artifact.contracts.tokenDeployer, "coordinator", coordinator]]) {
      const data = encodeFunctionData({ abi: contract.abi, functionName: name });
      const raw = await rpc(url, "eth_call", [{ to: target, data }, block]);
      if (!same(decodeFunctionResult({ abi: contract.abi, functionName: name, data: raw }), value)) throw Error("role_mismatch");
    }
    return { blockHash: head.hash, creationBlockHash: receipt.blockHash, coordinator, tokenDeployer, runtimeHashes: hashes };
  }));
  if (JSON.stringify(results[0]) !== JSON.stringify(results[1])) throw Error("rpc_state_disagreement");
  return { kind: "finalized-coordinator-verification", chainId: 8453, finalizedBlock: height.toString(), compiler: artifact.compiler,
    transactionHash: config.transactionHash, operator, deployer, ...results[0], signed: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const config = JSON.parse((await readFile(process.argv[2], "utf8")).replace(/^\uFEFF/, ""));
    console.log(JSON.stringify(await verifyCoordinatorDeployment(compileProgressive(), config,
      [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL]), null, 2));
  } catch (error) { console.error(JSON.stringify({ ok: false, error: error.message, broadcast: false })); process.exitCode = 1; }
}
