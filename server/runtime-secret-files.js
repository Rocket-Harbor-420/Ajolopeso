import { readFile } from "node:fs/promises";

const FILE_BACKED_SECRETS = Object.freeze([
  "DATABASE_URL",
  "CUSTOMER_TOKEN_HMAC_SECRET",
  "OPERATIONS_BEARER_TOKEN",
  "METRICS_BEARER_TOKEN",
  "WEBHOOK_ENCRYPTION_KEY",
  "WEBHOOK_SIGNING_SECRET",
  "BASE_MAINNET_RPC_URL",
  "BASE_MAINNET_RPC_FALLBACK_URL",
  "ARC_MAINNET_RPC_URL",
  "ARC_MAINNET_RPC_FALLBACK_URL",
  "ARBITRUM_SEPOLIA_RPC_URL",
  "BASE_SEPOLIA_RPC_URL",
  "BNB_TESTNET_RPC_URL",
  "POLYGON_AMOY_RPC_URL",
  "ETHEREUM_SEPOLIA_RPC_URL",
  "X_LAYER_TESTNET_RPC_URL",
  "ARC_TESTNET_RPC_URL",
]);

export async function loadRuntimeSecretFiles(env = process.env, readSecretFile = readFile) {
  for (const name of FILE_BACKED_SECRETS) {
    const fileVariable = `${name}_FILE`;
    const filePath = env[fileVariable];
    if (!filePath) continue;
    if (env[name] !== undefined) {
      throw new Error(`Configure either ${name} or ${fileVariable}, not both.`);
    }

    let contents;
    try {
      contents = await readSecretFile(filePath, "utf8");
    } catch {
      throw new Error(`Unable to read ${fileVariable}.`);
    }
    const value = contents.replace(/[\r\n]+$/u, "");
    if (value.trim().length === 0) throw new Error(`${fileVariable} is empty.`);

    env[name] = value;
    delete env[fileVariable];
  }
  return env;
}
