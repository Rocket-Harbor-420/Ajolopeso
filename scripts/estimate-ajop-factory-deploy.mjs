import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeAbiParameters, encodeDeployData, formatEther, getAddress, serializeTransaction,
  toFunctionSelector, zeroAddress,
} from "viem";

const FEE_ORACLE = "0x420000000000000000000000000000000000000f";

function publicAddress(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw new Error("Invalid " + label + ".");
  const address = getAddress(value);
  if (address === zeroAddress) throw new Error("Invalid " + label + ".");
  return address;
}

function quantity(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw new Error("Invalid RPC " + label + ".");
  return BigInt(value);
}

/** Read-only estimate for factory deployment. It never signs or broadcasts. */
export async function estimateAjopFactory({ artifact, operator, deployer, rpcUrl, fetchImpl = fetch, now = Date.now }) {
  const owner = publicAddress(operator, "operator");
  const data = encodeDeployData({
    abi: artifact.contract.abi, bytecode: "0x" + artifact.contract.evm.bytecode.object, args: [owner],
  });
  return estimateAjopCreation({ data, deployer, rpcUrl, fetchImpl, now, scope: "factory deployment only", operator: owner });
}

// Also supports later, unsigned creations in a proposed sequence. The offset
// affects fee serialization only and never changes the observed chain nonce.
export async function estimateAjopCreation({ data, deployer, to, rpcUrl, fetchImpl = fetch, now = Date.now,
  scope, operator, nonceOffset = 0 }) {
  const sender = publicAddress(deployer, "deployer");
  const owner = publicAddress(operator, "operator");
  const target = to === undefined ? undefined : publicAddress(to, "target");
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(data || "") || !Number.isSafeInteger(nonceOffset) || nonceOffset < 0) {
    throw new Error("Invalid creation data or nonce offset.");
  }
  let endpoint;
  try { endpoint = new URL(rpcUrl); } catch { throw new Error("An HTTPS RPC URL is required."); }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash) {
    throw new Error("An HTTPS RPC URL without userinfo or a fragment is required.");
  }
  let id = 0;
  async function rpc(method, params) {
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      });
      const payload = await response.json();
      if (!response.ok || payload.error || payload.result === undefined) throw new Error();
      return payload.result;
    } catch { throw new Error("RPC request failed for " + method + "."); }
  }
  if (quantity(await rpc("eth_chainId", []), "chain ID") !== 8453n) throw new Error("Base Mainnet is required.");
  const block = await rpc("eth_blockNumber", []);
  quantity(block, "block number");
  const [header, priorityRaw, gasRaw, balanceRaw, nonceRaw, pendingNonceRaw] = await Promise.all([
    rpc("eth_getBlockByNumber", [block, false]),
    rpc("eth_maxPriorityFeePerGas", []),
    rpc("eth_estimateGas", [{ from: sender, ...(target ? { to: target } : {}), data, value: "0x0" }, block]),
    rpc("eth_getBalance", [sender, block]),
    rpc("eth_getTransactionCount", [sender, block]),
    rpc("eth_getTransactionCount", [sender, "pending"]),
  ]);
  const baseFee = quantity(header?.baseFeePerGas, "base fee");
  const priority = quantity(priorityRaw, "priority fee");
  const gas = quantity(gasRaw, "gas estimate");
  const balance = quantity(balanceRaw, "balance");
  const nonce = quantity(nonceRaw, "nonce");
  if (quantity(pendingNonceRaw, "pending nonce") !== nonce) throw new Error("Pending nonce differs from observed nonce.");
  if (!gas || nonce + BigInt(nonceOffset) > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid gas or nonce.");
  const gasLimit = (gas * 12000n + 9999n) / 10000n;
  const maxFeePerGas = ((2n * baseFee + priority) * 12000n + 9999n) / 10000n;
  const sizeProbe = serializeTransaction({
    type: "eip1559", chainId: 8453, nonce: Number(nonce) + nonceOffset, gas: gasLimit, maxFeePerGas,
    maxPriorityFeePerGas: priority, value: 0n, data, ...(target ? { to: target } : {}),
  // Full-width placeholders preserve signature length in RLP. Small integers are trimmed.
  }, { r: "0x" + "11".repeat(32), s: "0x" + "22".repeat(32), yParity: 1 });
  const uint = (v) => encodeAbiParameters([{ type: "uint256" }], [v]).slice(2);
  const [l1Raw, operatorRaw] = await Promise.all([
    rpc("eth_call", [{ to: FEE_ORACLE, data: toFunctionSelector("getL1FeeUpperBound(uint256)") + uint(BigInt((sizeProbe.length - 2) / 2)) }, block]),
    rpc("eth_call", [{ to: FEE_ORACLE, data: toFunctionSelector("getOperatorFee(uint256)") + uint(gasLimit) }, block]),
  ]);
  const l1Fee = quantity(l1Raw, "L1 fee");
  const operatorFee = quantity(operatorRaw, "operator fee");
  const total = gasLimit * maxFeePerGas + l1Fee + operatorFee;
  const timestamp = now();
  return {
    scope, chainId: 8453, block: quantity(block, "block").toString(),
    operator: owner, deployer: sender, observedAt: new Date(timestamp).toISOString(),
    expiresAt: new Date(timestamp + 300000).toISOString(), estimatedGas: gas.toString(),
    deployerNonce: (nonce + BigInt(nonceOffset)).toString(), observedNonce: nonce.toString(), priorityFeePerGasWei: priority.toString(),
    transactionSizeBytesForL1UpperBound: (sizeProbe.length - 2) / 2,
    gasLimitWithBuffer: gasLimit.toString(), maxFeePerGasWei: maxFeePerGas.toString(),
    l1FeeUpperBoundWei: l1Fee.toString(), operatorFeeWei: operatorFee.toString(),
    maxTotalFeeEth: formatEther(total), balanceEth: formatEther(balance),
    fundingShortfallWei: (total > balance ? total - balance : 0n).toString(), signed: false, broadcast: false,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf("--" + name); return i < 0 ? null : process.argv[i + 1]; };
  try {
    const artifact = JSON.parse(await fs.readFile("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
    const quote = await estimateAjopFactory({ artifact, operator: arg("operator"), deployer: arg("deployer"),
      rpcUrl: process.env.BASE_MAINNET_RPC_URL });
    process.stdout.write(JSON.stringify(quote, null, 2) + "\n");
  } catch (error) {
    process.stderr.write(String(error.message || "Estimate failed.") + "\n");
    process.exitCode = 1;
  }
}
