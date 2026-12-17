import { Pool } from "pg";
import { postgresConnectionOptions } from "./postgres-connection.js";
import { provisionMerchant } from "./merchant-provisioning.js";
import { resolvePaymentRuntimeConfig } from "./payment-runtime-config.js";
import { readFile } from "node:fs/promises";

function arg(name, required = true) {
  const flag = `--${name}`;
  const index = process.argv.indexOf(flag);
  if (index < 0 || !process.argv[index + 1]) {
    if (!required) return null;
    throw new Error(`${flag} is required.`);
  }
  return process.argv[index + 1];
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const chainId = Number(arg("chain-id"));
const tokenDecimalsValue = arg("token-decimals", false);
const pool = new Pool({
  ...postgresConnectionOptions(),
  max: 1,
  connectionTimeoutMillis: 5000,
});

try {
  const result = await provisionMerchant({
    pool,
    name: arg("name"),
    chainId,
    tokenAddress: arg("token-address"),
    tokenSymbol: arg("token-symbol", false) ?? undefined,
    tokenDecimals: tokenDecimalsValue === null ? undefined : Number(tokenDecimalsValue),
    recipient: arg("recipient"),
    origins: arg("origins").split(",").map((value) => value.trim()),
    environment: arg("environment"),
    recipientProof: arg("recipient-proof-file", false) ? JSON.parse(await readFile(arg("recipient-proof-file"), "utf8")) : undefined,
    productionPaymentsEnabled: process.env.PAYMENT_MODE === "production" && process.env.PRODUCTION_PAYMENTS_ENABLED === "true",
    arcPaymentsEnabled: chainId === 5042 && process.env.PAYMENT_MODE === "production" &&
      Boolean(resolvePaymentRuntimeConfig(process.env).rpcUrls[5042]),
  });
  process.stdout.write(`${JSON.stringify({ ...result, apiKeyWarning: "Shown once. Store in the merchant server secret manager; never commit or send it to the browser." })}\n`);
} finally {
  await pool.end();
}
