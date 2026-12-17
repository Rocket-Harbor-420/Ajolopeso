import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeAbiParameters,
  encodeDeployData,
  formatEther,
  keccak256,
  serializeTransaction,
  toFunctionSelector,
} from "viem";

const BASE_CHAIN_ID = 8453;
const GAS_PRICE_ORACLE = "0x420000000000000000000000000000000000000f";
const L2_GAS_BUFFER_BPS = 12000n;
const L2_GAS_PRICE_BUFFER_BPS = 12000n;
const QUOTE_TTL_SECONDS = 300;
const root = process.cwd();
const artifactPath = path.join(root, "out-solcjs", "BaseUsdcInvoiceRouter.json");

function requireAddress(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{40}$/i.test(value) || /^0x0{40}$/i.test(value)) {
    throw new TypeError(`${label} must be a non-zero EVM address.`);
  }
  return value.toLowerCase();
}

function parseQuantity(value, label) {
  if (typeof value !== "string" || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value)) {
    throw new Error(`RPC returned an invalid ${label}.`);
  }
  return BigInt(value);
}

function parseAbiUint256(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) {
    throw new Error(`RPC returned an invalid ${label}.`);
  }
  return BigInt(value);
}

function ceilBps(value, bps) {
  return (value * bps + 9999n) / 10000n;
}

async function estimateBaseUsdcRouterDeployment({
  rpcUrl,
  treasury,
  invoiceManager,
  deployer,
  fetchImpl = globalThis.fetch,
  now = Date.now,
}) {
  let endpoint;
  try { endpoint = new URL(rpcUrl); } catch { throw new TypeError("BASE_MAINNET_RPC_URL must be an HTTPS RPC URL."); }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash) {
    throw new TypeError("BASE_MAINNET_RPC_URL must be HTTPS and must not contain userinfo or a fragment.");
  }
  const treasuryAddress = requireAddress(treasury, "treasury");
  const managerAddress = requireAddress(invoiceManager, "invoiceManager");
  const deployerAddress = requireAddress(deployer, "deployer");
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch-compatible RPC transport is required.");

  const artifact = JSON.parse(await readFile(artifactPath, "utf8"));
  const deploymentData = encodeDeployData({
    abi: artifact.abi,
    bytecode: `0x${artifact.evm.bytecode.object}`,
    args: [treasuryAddress, managerAddress],
  });

  let requestId = 0;
  const rpc = async (method, params) => {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new Error(`RPC request failed for ${method}.`);
    }
    if (!response.ok) throw new Error(`RPC request failed for ${method}.`);
    const payload = await response.json().catch(() => null);
    if (!payload || payload.error || !Object.hasOwn(payload, "result")) {
      throw new Error(`RPC request failed for ${method}.`);
    }
    return payload.result;
  };

  const chainId = parseQuantity(await rpc("eth_chainId", []), "chain ID");
  if (chainId !== BigInt(BASE_CHAIN_ID)) throw new Error(`Wrong chain: expected Base Mainnet (${BASE_CHAIN_ID}).`);

  const blockNumberHex = await rpc("eth_blockNumber", []);
  const blockNumber = parseQuantity(blockNumberHex, "block number");
  const quoteBlock = `0x${blockNumber.toString(16)}`;
  const [block, priorityFeeHex, estimateHex, balanceHex, nonceHex] = await Promise.all([
    rpc("eth_getBlockByNumber", [quoteBlock, false]),
    rpc("eth_maxPriorityFeePerGas", []),
    rpc("eth_estimateGas", [{ from: deployerAddress, data: deploymentData, value: "0x0" }, quoteBlock]),
    rpc("eth_getBalance", [deployerAddress, quoteBlock]),
    rpc("eth_getTransactionCount", [deployerAddress, quoteBlock]),
  ]);
  const baseFeePerGas = parseQuantity(block?.baseFeePerGas, "base fee per gas");
  const priorityFeePerGas = parseQuantity(priorityFeeHex, "priority fee per gas");
  const estimatedGas = parseQuantity(estimateHex, "gas estimate");
  const deployerBalance = parseQuantity(balanceHex, "deployer balance");
  const nonce = parseQuantity(nonceHex, "deployer nonce");
  if (nonce > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid deployer nonce.");
  if (estimatedGas === 0n) throw new Error("RPC returned a zero gas estimate.");

  const gasLimitWithBuffer = ceilBps(estimatedGas, L2_GAS_BUFFER_BPS);
  const maxFeePerGas = ceilBps((2n * baseFeePerGas) + priorityFeePerGas, L2_GAS_PRICE_BUFFER_BPS);
  const transactionSizeProbe = serializeTransaction({
    type: "eip1559",
    chainId: BASE_CHAIN_ID,
    nonce: Number(nonce),
    gas: gasLimitWithBuffer,
    maxFeePerGas,
    maxPriorityFeePerGas: priorityFeePerGas,
    value: 0n,
    data: deploymentData,
  }, {
    // Full-width placeholders preserve the actual signature length in RLP.
    r: "0x" + "11".repeat(32),
    s: "0x" + "22".repeat(32),
    yParity: 1,
  });

  const encodeUint = (value) => encodeAbiParameters([{ type: "uint256" }], [value]).slice(2);
  const l1FeeSelector = toFunctionSelector("getL1FeeUpperBound(uint256)");
  const operatorFeeSelector = toFunctionSelector("getOperatorFee(uint256)");
  const [l1FeeHex, operatorFeeHex] = await Promise.all([
    rpc("eth_call", [{ to: GAS_PRICE_ORACLE, data: `${l1FeeSelector}${encodeUint(BigInt((transactionSizeProbe.length - 2) / 2))}` }, quoteBlock]),
    rpc("eth_call", [{ to: GAS_PRICE_ORACLE, data: `${operatorFeeSelector}${encodeUint(gasLimitWithBuffer)}` }, quoteBlock]),
  ]);
  const l1FeeUpperBound = parseAbiUint256(l1FeeHex, "L1 fee upper bound");
  const operatorFee = parseAbiUint256(operatorFeeHex, "operator fee");
  const l2ExecutionFeeEstimate = estimatedGas * (baseFeePerGas + priorityFeePerGas);
  const maxL2ExecutionFee = gasLimitWithBuffer * maxFeePerGas;
  const maxTotalFee = maxL2ExecutionFee + l1FeeUpperBound + operatorFee;
  const fundingShortfall = deployerBalance >= maxTotalFee ? 0n : maxTotalFee - deployerBalance;
  const observedAt = now();

  return {
    network: "Base Mainnet",
    chainId: BASE_CHAIN_ID,
    blockNumber: blockNumber.toString(),
    observedAt: new Date(observedAt).toISOString(),
    expiresAt: new Date(observedAt + QUOTE_TTL_SECONDS * 1000).toISOString(),
    deployer: deployerAddress,
    treasury: treasuryAddress,
    invoiceManager: managerAddress,
    deployerNonce: nonce.toString(),
    constructorDataKeccak: keccak256(deploymentData),
    transactionSizeBytesForL1UpperBound: (transactionSizeProbe.length - 2) / 2,
    feeModel: "L2 execution + L1 data upper bound + operator fee; 20% buffer on estimated gas and max gas price",
    estimatedGas: estimatedGas.toString(),
    gasLimitWithBuffer: gasLimitWithBuffer.toString(),
    baseFeePerGasWei: baseFeePerGas.toString(),
    priorityFeePerGasWei: priorityFeePerGas.toString(),
    maxFeePerGasWei: maxFeePerGas.toString(),
    l2ExecutionFeeEstimateWei: l2ExecutionFeeEstimate.toString(),
    maxL2ExecutionFeeWei: maxL2ExecutionFee.toString(),
    l1FeeUpperBoundWei: l1FeeUpperBound.toString(),
    operatorFeeWei: operatorFee.toString(),
    maxTotalFeeWei: maxTotalFee.toString(),
    maxTotalFeeEth: formatEther(maxTotalFee),
    deployerBalanceWei: deployerBalance.toString(),
    fundingShortfallWei: fundingShortfall.toString(),
  };
}

export { estimateBaseUsdcRouterDeployment };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const value = (name) => {
    const index = process.argv.indexOf(`--${name}`);
    return index < 0 ? null : process.argv[index + 1] ?? null;
  };
  if (!process.env.BASE_MAINNET_RPC_URL) throw new Error("Set BASE_MAINNET_RPC_URL in the current process; the endpoint is never printed.");
  const result = await estimateBaseUsdcRouterDeployment({
    rpcUrl: process.env.BASE_MAINNET_RPC_URL,
    treasury: value("treasury"),
    invoiceManager: value("manager"),
    deployer: value("deployer"),
  });
  console.log(JSON.stringify(result, null, 2));
}
