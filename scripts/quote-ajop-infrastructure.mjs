import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { encodeDeployData, getContractAddress, keccak256 } from "viem";
import { estimateAjopCreation, estimateAjopFactory } from "./estimate-ajop-factory-deploy.mjs";
import { prepareComponents } from "./prepare-ajop-components.mjs";

// Read-only. The sale initialization is deliberately excluded because it needs
// approved launch configuration and a deployed factory and component addresses.
export async function quoteInfrastructure(config, artifacts, urls, fetchImpl = fetch) {
  if (!Array.isArray(urls) || urls.length !== 2 ||
      new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("Two distinct RPC origins required.");
  const factoryQuotes = await Promise.all(urls.map(rpcUrl => estimateAjopFactory({
    artifact: artifacts, operator: config.operator, deployer: config.deployer, rpcUrl, fetchImpl
  })));
  const nonce = factoryQuotes[0].observedNonce;
  if (factoryQuotes.some(q => q.observedNonce !== nonce)) throw Error("RPC nonce disagreement.");
  const factory = getContractAddress({ from: config.deployer, nonce: BigInt(nonce) });
  const components = prepareComponents({ ...config, factory }, artifacts.components);
  const factoryData = encodeDeployData({ abi: artifacts.contract.abi,
    bytecode: "0x" + artifacts.contract.evm.bytecode.object, args: [config.operator] });
  const creations = [
    { name: "factory", data: factoryData, offset: 0, quotes: factoryQuotes },
    { name: "liquidity", data: components.liquidity.data, offset: 1 },
    { name: "budget", data: components.budget.data, offset: 2 }
  ];
  for (const item of creations.slice(1)) {
    item.quotes = await Promise.all(urls.map(rpcUrl => estimateAjopCreation({
      data: item.data, deployer: config.deployer, operator: config.operator, rpcUrl,
      fetchImpl, nonceOffset: item.offset, scope: item.name + " deployment only"
    })));
  }
  for (const item of creations) {
    if (item.quotes.some(q => q.observedNonce !== nonce)) throw Error("Nonce changed during quote.");
  }
  const items = creations.map(item => ({
    name: item.name, predictedAddress: getContractAddress({ from: config.deployer, nonce: BigInt(nonce) + BigInt(item.offset) }),
    creationDataKeccak: keccak256(item.data),
    maxFeeWei: "0",
    observations: item.quotes.map(q => ({ block: q.block, expiresAt: q.expiresAt,
      gasLimitWithBuffer: q.gasLimitWithBuffer, maxFeePerGasWei: q.maxFeePerGasWei,
      l1FeeUpperBoundWei: q.l1FeeUpperBoundWei, operatorFeeWei: q.operatorFeeWei,
      // The factory estimator returns ETH for display. Convert from its exact
      // gas and fee components to wei below, without floating point.
      executionGasPriceCapWei: q.maxFeePerGasWei }))
  }));
  // Factory and component estimates share the same integer fee formula.
  for (let i = 0; i < items.length; i++) {
    const fees = creations[i].quotes.map(q => BigInt(q.gasLimitWithBuffer) * BigInt(q.maxFeePerGasWei)
      + BigInt(q.l1FeeUpperBoundWei) + BigInt(q.operatorFeeWei));
    items[i].maxFeeWei = fees.reduce((a, b) => a > b ? a : b, 0n).toString();
  }
  return { chainId: 8453, scenarioOnly: true, signed: false, broadcast: false, authorization: false,
    deployer: config.deployer, operator: config.operator, lpRecipient: config.lpRecipient,
    governance: { votingDelayBlocks: config.votingDelayBlocks, votingPeriodBlocks: config.votingPeriodBlocks,
      executionDelayBlocks: config.executionDelayBlocks, quorumBps: config.quorumBps },
    creations: items, infrastructureFeeUpperBoundWei: items.reduce((n, x) => n + BigInt(x.maxFeeWei), 0n).toString(),
    excluded: ["factory launch call and its internal deployments", "sale activation", "verification and ongoing operations"],
    warning: "Sequential nonces and role assignments are hypothetical. Requote after approval. This is not a complete launch budget." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const config = JSON.parse(await readFile(process.argv[2], "utf8"));
  const artifacts = JSON.parse(await readFile("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
  artifacts.components = JSON.parse(await readFile("out-solcjs/ajop-launch/AjopLaunchComponents.json", "utf8"));
  console.log(JSON.stringify(await quoteInfrastructure(config, artifacts,
    [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL]), null, 2));
}
