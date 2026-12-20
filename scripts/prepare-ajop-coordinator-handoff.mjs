import { pathToFileURL } from "node:url";
import { encodeDeployData, getAddress, getContractAddress, keccak256, zeroAddress } from "viem";
import { compileProgressive } from "./prepare-ajop-progressive-deployment.mjs";
import { estimateAjopCreation } from "./estimate-ajop-factory-deploy.mjs";

// Read-only preparation for the coordinator only. Never signs or broadcasts.
export async function prepareCoordinatorHandoff({ artifact, operator, deployer, urls, fetchImpl = fetch, now = Date.now }) {
  operator = getAddress(operator);
  deployer = getAddress(deployer);
  if (operator === zeroAddress || deployer === zeroAddress || !Array.isArray(urls) || urls.length !== 2 ||
      new Set(urls.map(url => new URL(url).origin)).size !== 2) throw Error("Two distinct RPC origins and nonzero public addresses are required.");
  const contract = artifact.contracts.coordinator;
  const data = encodeDeployData({ abi: contract.abi, bytecode: "0x" + contract.evm.bytecode.object, args: [operator] });
  const quotes = await Promise.all(urls.map(rpcUrl => estimateAjopCreation({ data, deployer, operator, rpcUrl, fetchImpl, now,
    scope: "progressive coordinator and token deployer only; no token mint or sale" })));
  if (quotes.some(q => q.observedNonce !== quotes[0].observedNonce || BigInt(q.fundingShortfallWei) !== 0n)) {
    throw Error("RPC nonce disagreement or insufficient balance.");
  }
  const max = key => quotes.reduce((n, q) => BigInt(q[key]) > n ? BigInt(q[key]) : n, 0n);
  const hex = n => "0x" + n.toString(16);
  const nonce = BigInt(quotes[0].observedNonce);
  const expiresAt = new Date(Math.min(...quotes.map(q => Date.parse(q.expiresAt)))).toISOString();
  if (Date.parse(expiresAt) <= now()) throw Error("Quote expired.");
  return { kind: "unsigned-progressive-coordinator-handoff", chainId: 8453, operator, deployer,
    predictedAddress: getContractAddress({ from: deployer, nonce }), dataKeccak256: keccak256(data), expiresAt,
    compiler: artifact.compiler, scope: "Deploy coordinator and its token deployer only. No AJOP mint, sale, USDC transfer or launch.",
    observations: quotes.map(q => ({ block: q.block, maxTotalFeeEth: q.maxTotalFeeEth, balanceEth: q.balanceEth,
      l1FeeUpperBoundWei: q.l1FeeUpperBoundWei, operatorFeeWei: q.operatorFeeWei })),
    transaction: { type: "0x2", chainId: "0x2105", from: deployer, nonce: hex(nonce), value: "0x0", data,
      gas: hex(max("gasLimitWithBuffer")), maxFeePerGas: hex(max("maxFeePerGasWei")),
      maxPriorityFeePerGas: hex(max("priorityFeePerGasWei")) },
    signed: false, broadcast: false, readyForWalletReview: true,
    next: "Verify network, sender, creation data, gas and operator in the wallet. After confirmation verify deployed bytecode before any separate launch call." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [operator, deployer] = process.argv.slice(2);
  const urls = [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL];
  if (!operator || !deployer || urls.some(url => !url)) throw Error("Provide operator, deployer and two HTTPS RPC environment variables.");
  console.log(JSON.stringify(await prepareCoordinatorHandoff({ artifact: compileProgressive(), operator, deployer, urls }), null, 2));
}
