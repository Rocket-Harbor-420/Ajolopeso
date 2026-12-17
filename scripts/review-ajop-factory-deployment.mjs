import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeDeployData, getAddress, getContractAddress, keccak256 } from "viem";
import { compileAjopLaunch } from "./compile-ajop-launch.mjs";
import { estimateAjopFactory } from "./estimate-ajop-factory-deploy.mjs";

const quantity = value => {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw Error("Invalid RPC quantity.");
  return BigInt(value);
};
const digest = hex => createHash("sha256").update(Buffer.from(hex.slice(2), "hex")).digest("hex");

export function expectedFactoryRuntime(artifact, operator) {
  const deployed = artifact.contract.evm.deployedBytecode;
  const references = Object.values(deployed.immutableReferences ?? {});
  if (references.length !== 1 || !references[0].length) throw Error("Unexpected factory immutables.");
  const bytes = Buffer.from(deployed.object, "hex");
  const value = Buffer.from(getAddress(operator).slice(2).padStart(64, "0"), "hex");
  for (const { start, length } of references[0]) {
    if (!Number.isSafeInteger(start) || length !== 32 || start < 0 || start + length > bytes.length ||
        bytes.subarray(start, start + length).some(b => b !== 0)) throw Error("Invalid immutable reference.");
    value.copy(bytes, start);
  }
  return `0x${bytes.toString("hex")}`;
}

// Review a factory creation at one block. No signing or submission methods are supported.
export async function reviewAjopFactory({ artifact, operator, deployer, urls, fetchImpl = fetch, now = Date.now }) {
  const fresh = compileAjopLaunch();
  if (JSON.stringify(fresh) !== JSON.stringify(artifact)) throw Error("Factory artifact differs from current source.");
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(u => {
    try { const p = new URL(u); return p.protocol !== "https:" || p.username || p.password || p.hash; } catch { return true; }
  }) || new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("Two independent HTTPS RPC origins required.");
  const owner = getAddress(operator), sender = getAddress(deployer);
  if (/^0x0{40}$/i.test(owner) || /^0x0{40}$/i.test(sender)) throw Error("Nonzero roles required.");
  const quote = await estimateAjopFactory({ artifact, operator: owner, deployer: sender, rpcUrl: urls[0], fetchImpl, now });
  const data = encodeDeployData({ abi: artifact.contract.abi, bytecode: `0x${artifact.contract.evm.bytecode.object}`, args: [owner] });
  const expectedRuntime = expectedFactoryRuntime(fresh, owner);
  const block = `0x${BigInt(quote.block).toString(16)}`;
  const providers = await Promise.all(urls.map(async url => {
    const allowed = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getTransactionCount", "eth_getCode", "eth_getBalance", "eth_call", "eth_estimateGas"]);
    async function rpc(method, params) {
      if (!allowed.has(method)) throw Error("RPC method prohibited.");
      try {
        const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) });
        const body = await response.json();
        if (!response.ok || body.error || !Object.hasOwn(body, "result")) throw Error();
        return body.result;
      } catch { throw Error(`Read-only RPC failed: ${method}.`); }
    }
    const [chain, header, nonce, pending, balance] = await Promise.all([
      rpc("eth_chainId", []), rpc("eth_getBlockByNumber", [block, false]),
      rpc("eth_getTransactionCount", [sender, block]), rpc("eth_getTransactionCount", [sender, "pending"]),
      rpc("eth_getBalance", [sender, block])]);
    if (quantity(chain) !== 8453n || quantity(nonce) !== quantity(pending) || quantity(nonce) > BigInt(Number.MAX_SAFE_INTEGER) ||
        !/^0x[0-9a-f]{64}$/i.test(header?.hash ?? "")) {
      throw Error("Chain, nonce or block is invalid.");
    }
    const predicted = getContractAddress({ from: sender, nonce: quantity(nonce) });
    const [code, runtime, gas] = await Promise.all([rpc("eth_getCode", [predicted, block]),
      rpc("eth_call", [{ from: sender, data, value: "0x0" }, block]), rpc("eth_estimateGas", [{ from: sender, data, value: "0x0" }, block])]);
    const maximum = BigInt(quote.gasLimitWithBuffer) * BigInt(quote.maxFeePerGasWei) + BigInt(quote.l1FeeUpperBoundWei) + BigInt(quote.operatorFeeWei);
    if (code !== "0x" || typeof runtime !== "string" || runtime.toLowerCase() !== expectedRuntime ||
        (runtime.length - 2) / 2 !== fresh.runtimeBytes || quantity(gas) > BigInt(quote.gasLimitWithBuffer) || quantity(balance) < maximum) {
      throw Error("Predicted address, runtime, gas or funding failed verification.");
    }
    return { origin: new URL(url).origin, blockHash: header.hash, nonce: quantity(nonce).toString(),
      balanceWei: quantity(balance).toString(), predictedAddress: predicted, estimatedGas: quantity(gas).toString(), runtimeSha256: digest(runtime) };
  }));
  if (["blockHash", "nonce", "runtimeSha256", "predictedAddress"].some(k => providers[0][k] !== providers[1][k]) || Date.parse(quote.expiresAt) <= now()) {
    throw Error("RPC providers disagree or quote expired.");
  }
  return { kind: "ajop-factory-readonly-review", chainId: 8453, compiler: fresh.compiler,
    creationDataKeccak: keccak256(data), operator: owner, deployer: sender, quote, providers,
    authorization: false, signed: false, broadcast: false,
    remaining: ["confirm operator and deployer control", "approve current fee ceiling", "separately review launch configuration and launch transaction"] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = name => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
  const artifact = JSON.parse(await readFile("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
  console.log(JSON.stringify(await reviewAjopFactory({ artifact, operator: arg("operator"), deployer: arg("deployer"),
    urls: [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL] }), null, 2));
}
