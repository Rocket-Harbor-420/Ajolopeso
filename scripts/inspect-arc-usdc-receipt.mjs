import { inspectArcUsdcReceipt } from "../sdk/arc-usdc-inspector.js";

const [network, transactionHash] = process.argv.slice(2);
const networks = {
  arc: { chainId: 5042, rpcUrl: process.env.ARC_MAINNET_RPC_URL || "https://rpc.mainnet.arc.io" },
  "arc-testnet": { chainId: 5042002, rpcUrl: process.env.ARC_TESTNET_RPC_URL || "https://rpc.testnet.arc.io" },
};
if (!networks[network] || !transactionHash || process.argv.length !== 4) {
  console.error("Usage: node scripts/inspect-arc-usdc-receipt.mjs arc|arc-testnet 0xTRANSACTION_HASH");
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(await inspectArcUsdcReceipt({ ...networks[network], transactionHash })));
  } catch {
    console.error("Arc receipt inspection failed. Check network, receipt status and RPC availability.");
    process.exitCode = 1;
  }
}
