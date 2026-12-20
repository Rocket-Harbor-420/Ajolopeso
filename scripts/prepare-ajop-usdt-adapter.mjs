import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createPublicClient, http, encodeDeployData, getAddress, keccak256, parseAbi, zeroAddress } from "viem";
import { compileUsdtAdapter } from "./compile-ajop-usdt-adapter.mjs";
import { estimateAjopCreation } from "./estimate-ajop-factory-deploy.mjs";
import { reviewRoute, ROUTE } from "./review-base-usdt-ajop-route.mjs";

const address = value => {
  const result = getAddress(value);
  if (result === zeroAddress) throw Error("Zero address.");
  return result;
};
const hash = value => {
  if (!/^0x[0-9a-f]{64}$/i.test(value || "")) throw Error("Expected runtime hash required.");
  return value.toLowerCase();
};

export function reviewedRoutePins(config) {
  if (config?.operatorReviewedRoute !== true || address(config.usdt) !== address(ROUTE.usdt) ||
      address(config.router) !== address(ROUTE.router)) throw Error("Reviewed route required.");
  return { routerCode: hash(config.routerRuntimeKeccak256),
    usdtCode: hash(config.usdtRuntimeKeccak256), usdcCode: hash(config.usdcRuntimeKeccak256),
    factoryCode: hash(config.factoryRuntimeKeccak256), pairCode: hash(config.pairRuntimeKeccak256),
    factory: address(config.factory), pair: address(config.pair),
  };
}

export function assertReviewedRoute(pins, route) {
  if (Object.entries(pins).some(([key, value]) => String(route[key]).toLowerCase() !== value.toLowerCase())) {
    throw Error("Reviewed route changed.");
  }
}

// Only prepares data after the sale exists. No private keys or broadcast methods.
export async function prepareAdapter(config, artifact, clients, urls) {
  const pins = reviewedRoutePins(config);
  const sale = address(config.sale), deployer = address(config.deployer);
  const saleHash = hash(config.saleRuntimeKeccak256);
  const route = await reviewRoute(clients);
  assertReviewedRoute(pins, route);
  const saleAbi = parseAbi(["function ajop() view returns (address)", "function treasury() view returns (address)"]);
  const blockNumber = BigInt(route.blockNumber);
  const saleObservations = await Promise.all(clients.map(async client => {
    const code = await client.getCode({ address: sale, blockNumber });
    if (!code || keccak256(code).toLowerCase() !== saleHash) throw Error("Sale runtime mismatch.");
    const [token, treasury] = await Promise.all(["ajop", "treasury"].map(functionName =>
      client.readContract({ address: sale, abi: saleAbi, functionName, blockNumber })));
    return [address(token), address(treasury)];
  }));
  if (JSON.stringify(saleObservations[0]) !== JSON.stringify(saleObservations[1])) throw Error("Sale observations disagree.");
  const data = encodeDeployData({ abi: artifact.contract.abi, bytecode: "0x" + artifact.contract.evm.bytecode.object,
    args: [address(ROUTE.usdt), sale, address(ROUTE.router)] });
  const quotes = await Promise.all(urls.map(rpcUrl => estimateAjopCreation({ data, deployer, operator: deployer,
    rpcUrl, scope: "USDT adapter deployment only" })));
  if (quotes[0].observedNonce !== quotes[1].observedNonce) throw Error("Nonce disagreement.");
  return { chainId: 8453, deployer, sale, usdt: ROUTE.usdt, router: ROUTE.router, routeBlock: route.blockNumber,
    creationDataKeccak: keccak256(data), transaction: { data, value: "0x0" }, quotes,
    signed: false, broadcast: false, authorization: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw Error("Provide an operator-reviewed public configuration file.");
  const config = JSON.parse(await readFile(process.argv[2], "utf8"));
  const artifact = JSON.parse(await readFile("out-solcjs/ajop-launch/BaseUsdtAjopSwapAdapter.json", "utf8"));
  if (JSON.stringify(artifact) !== JSON.stringify(compileUsdtAdapter())) throw Error("Recompile adapter first.");
  const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org",
    process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
  const clients = urls.map(url => createPublicClient({ transport: http(url, { retryCount: 0, timeout: 15000 }) }));
  console.log(JSON.stringify(await prepareAdapter(config, artifact, clients, urls), null, 2));
}
