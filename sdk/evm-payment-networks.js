import { EVM_TESTNETS } from "./evm-testnets.js";

// Production networks are defined separately and are never enabled by the
// merchant API unless PAYMENT_MODE=production is explicitly configured.
export const EVM_PRODUCTION_NETWORKS = Object.freeze({
  8453: Object.freeze({
    chainId: 8453,
    name: "Base Mainnet",
    environment: "production",
    tokens: Object.freeze({
      usdc: Object.freeze({
        symbol: "USDC",
        address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        decimals: 6,
      }),
    }),
  }),
});

export const EVM_PAYMENT_NETWORKS = Object.freeze({
  ...EVM_TESTNETS,
  ...EVM_PRODUCTION_NETWORKS,
});

export function getEvmPaymentNetwork(chainId, networks = EVM_TESTNETS) {
  let numericChainId;
  try {
    numericChainId = Number(BigInt(chainId));
  } catch {
    throw new Error("Order chainId must be an integer EVM payment network chain ID.");
  }
  const network = networks[numericChainId];
  if (!network) throw new Error(`Chain ID ${numericChainId} is not in the enabled EVM payment network allowlist.`);
  return network;
}

export function isTokenAllowedForNetwork(tokenAddress, network) {
  if (!network || !network.tokens) return true;
  const allowed = Object.values(network.tokens).some((token) => token.address.toLowerCase() === tokenAddress.toLowerCase());
  return allowed;
}
