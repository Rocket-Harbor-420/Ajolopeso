import { EVM_TESTNETS } from "../sdk/evm-testnets.js";
import { getProductionPaymentNetworks } from "../sdk/evm-payment-networks.js";

const TESTNET_RPC_ENV = Object.freeze({
  97: "BNB_TESTNET_RPC_URL",
  1952: "X_LAYER_TESTNET_RPC_URL",
  80002: "POLYGON_AMOY_RPC_URL",
  421614: "ARBITRUM_SEPOLIA_RPC_URL",
  84532: "BASE_SEPOLIA_RPC_URL",
  11155111: "ETHEREUM_SEPOLIA_RPC_URL",
  5042002: "ARC_TESTNET_RPC_URL",
});

export function resolvePaymentRuntimeConfig(env = process.env) {
  const mode = env.PAYMENT_MODE || "testnet";
  if (mode !== "testnet" && mode !== "production") throw new Error("PAYMENT_MODE must be either testnet or production.");
  if (env.PAYMENTS_PAUSED !== undefined && env.PAYMENTS_PAUSED !== "true" && env.PAYMENTS_PAUSED !== "false") {
    throw new Error("PAYMENTS_PAUSED must be either true or false.");
  }
  const paymentsPaused = env.PAYMENTS_PAUSED === undefined
    ? mode === "production"
    : env.PAYMENTS_PAUSED === "true";

  if (mode === "testnet") {
    const rpcUrls = Object.fromEntries(Object.entries(TESTNET_RPC_ENV)
      .filter(([, environmentName]) => env[environmentName])
      .map(([chainId, environmentName]) => [chainId, env[environmentName]]));
    if (Object.keys(rpcUrls).length === 0) {
      throw new Error(`Configure at least one testnet RPC URL: ${Object.values(TESTNET_RPC_ENV).join(", ")}.`);
    }
    for (const [chainId, url] of Object.entries(rpcUrls)) {
      if (!/^https:\/\//i.test(url)) throw new Error(`${TESTNET_RPC_ENV[chainId]} must use HTTPS.`);
      if (!EVM_TESTNETS[Number(chainId)]) throw new Error(`Unsupported testnet RPC chain ID ${chainId}.`);
    }
    return { mode, networkRegistry: EVM_TESTNETS, rpcUrls, minConfirmations: Number(env.MIN_CONFIRMATIONS || 2), paymentsPaused };
  }

  if (env.PRODUCTION_PAYMENTS_ENABLED !== "true") {
    throw new Error("Production mode requires PRODUCTION_PAYMENTS_ENABLED=true after launch controls are verified.");
  }
  if (env.ARC_PRODUCTION_PAYMENTS_ENABLED !== undefined && !["true", "false"].includes(env.ARC_PRODUCTION_PAYMENTS_ENABLED)) {
    throw new Error("ARC_PRODUCTION_PAYMENTS_ENABLED must be true or false.");
  }
  const endpoints = [env.BASE_MAINNET_RPC_URL, env.BASE_MAINNET_RPC_FALLBACK_URL];
  if (endpoints.some((url) => !url || !/^https:\/\//i.test(url))) {
    throw new Error("Production mode requires two HTTPS Base mainnet RPC URLs.");
  }
  if (new URL(endpoints[0]).origin === new URL(endpoints[1]).origin) {
    throw new Error("Base mainnet RPC endpoints must use different origins.");
  }
  if (!env.MIN_CONFIRMATIONS || !/^\d+$/.test(env.MIN_CONFIRMATIONS) || Number(env.MIN_CONFIRMATIONS) < 2) {
    throw new Error("Production mode requires an explicit MIN_CONFIRMATIONS value of at least 2.");
  }
  const arcEnabled = env.ARC_PRODUCTION_PAYMENTS_ENABLED === "true";
  const rpcUrls = { 8453: endpoints };
  if (arcEnabled) {
    const arc = [env.ARC_MAINNET_RPC_URL, env.ARC_MAINNET_RPC_FALLBACK_URL];
    let parsed;
    try { parsed = arc.map(url => new URL(url)); } catch { throw new Error("Arc production requires two distinct HTTPS RPC URLs."); }
    if (parsed.some(url => url.protocol !== "https:" || url.username || url.password || url.hash) || parsed[0].origin === parsed[1].origin) {
      throw new Error("Arc production requires two distinct HTTPS RPC URLs.");
    }
    rpcUrls[5042] = arc;
  }
  return {
    mode,
    networkRegistry: getProductionPaymentNetworks({ arcEnabled }),
    rpcUrls,
    minConfirmations: Number(env.MIN_CONFIRMATIONS),
    paymentsPaused,
  };
}
