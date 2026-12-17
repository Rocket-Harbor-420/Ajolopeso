// Testnet-only chain allowlist for the standalone merchant receipt verifier.
// Do not use these identifiers to imply that AJOP or production checkout is deployed.
export const EVM_TESTNETS = Object.freeze({
  97: Object.freeze({ chainId: 97, name: "BNB Smart Chain Testnet" }),
  1952: Object.freeze({ chainId: 1952, name: "X Layer Testnet" }),
  80002: Object.freeze({ chainId: 80002, name: "Polygon Amoy" }),
  421614: Object.freeze({ chainId: 421614, name: "Arbitrum Sepolia" }),
  84532: Object.freeze({ chainId: 84532, name: "Base Sepolia" }),
  11155111: Object.freeze({ chainId: 11155111, name: "Ethereum Sepolia" }),
  5042002: Object.freeze({ chainId: 5042002, name: "Arc Testnet" }),
});

export function getEvmTestnet(chainId) {
  let numericChainId;
  try {
    numericChainId = Number(BigInt(chainId));
  } catch {
    throw new Error("Order chainId must be an integer EVM testnet chain ID.");
  }
  const network = EVM_TESTNETS[numericChainId];
  if (!network) throw new Error(`Chain ID ${numericChainId} is not in the supported EVM testnet allowlist.`);
  return network;
}
