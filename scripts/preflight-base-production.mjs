import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadRuntimeSecretFiles } from "../server/runtime-secret-files.js";
import { resolvePaymentRuntimeConfig } from "../server/payment-runtime-config.js";
import { postgresConnectionOptions } from "../server/postgres-connection.js";
import { EVM_PRODUCTION_NETWORKS } from "../sdk/evm-payment-networks.js";

const BASE_CHAIN_ID = 8453;
const USDC_DECIMALS_SELECTOR = "0x313ce567";
const DEPLOY_SECRET_FILES = Object.freeze({
  DATABASE_URL: "database_url",
  CUSTOMER_TOKEN_HMAC_SECRET: "customer_token_hmac_secret",
  OPERATIONS_BEARER_TOKEN: "operations_bearer_token",
  BASE_MAINNET_RPC_URL: "base_mainnet_rpc_url",
  BASE_MAINNET_RPC_FALLBACK_URL: "base_mainnet_rpc_fallback_url",
});

function safeOrigin(endpoint) {
  return new URL(endpoint).origin;
}

async function jsonRpc(endpoint, method, params, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error(`Base RPC request failed for ${method}.`);
  }
  if (!response.ok) throw new Error(`Base RPC request failed for ${method} (HTTP ${response.status}).`);
  let payload;
  try { payload = await response.json(); } catch { throw new Error(`Base RPC returned invalid JSON for ${method}.`); }
  if (payload?.id !== 1 || payload?.error || !Object.hasOwn(payload || {}, "result")) {
    throw new Error(`Base RPC did not return a usable result for ${method}.`);
  }
  return payload.result;
}

/**
 * Read-only production preflight. It requires production configuration to be
 * explicitly selected, but refuses to pass unless intake remains paused.
 * Secret values and RPC URL paths are never returned in the result.
 */
export async function preflightBaseProduction({ env = process.env, readSecretFile = readFile, fetchImpl = globalThis.fetch } = {}) {
  const resolvedEnv = { ...env };
  for (const [name, filename] of Object.entries(DEPLOY_SECRET_FILES)) {
    if (resolvedEnv[name] === undefined && resolvedEnv[`${name}_FILE`] === undefined) {
      resolvedEnv[`${name}_FILE`] = fileURLToPath(new URL(`../deploy/secrets/${filename}`, import.meta.url));
    }
  }
  await loadRuntimeSecretFiles(resolvedEnv, readSecretFile);

  if (resolvedEnv.PAYMENT_MODE !== "production") throw new Error("PAYMENT_MODE must explicitly be production.");
  if (resolvedEnv.PRODUCTION_PAYMENTS_ENABLED !== "true") throw new Error("PRODUCTION_PAYMENTS_ENABLED must explicitly be true for this preflight.");
  if (resolvedEnv.PAYMENTS_PAUSED !== "true") throw new Error("PAYMENTS_PAUSED must be true during preflight.");
  if (resolvedEnv.PG_SSL !== "verify") throw new Error("PG_SSL must be verify for production preflight.");

  const dbUrl = new URL(postgresConnectionOptions(resolvedEnv).connectionString);
  for (const name of ["CUSTOMER_TOKEN_HMAC_SECRET", "OPERATIONS_BEARER_TOKEN"]) {
    if (Buffer.byteLength(resolvedEnv[name] || "", "utf8") < 32) throw new Error(`${name} must contain at least 32 bytes.`);
  }
  if (typeof fetchImpl !== "function") throw new Error("A fetch implementation is required for the read-only RPC checks.");

  const runtime = resolvePaymentRuntimeConfig(resolvedEnv);
  if (runtime.mode !== "production" || runtime.paymentsPaused !== true) {
    throw new Error("Runtime configuration did not resolve to paused Base production mode.");
  }
  const endpoints = runtime.rpcUrls[BASE_CHAIN_ID];
  const origins = endpoints.map(safeOrigin);
  if (new Set(origins).size !== 2) throw new Error("Base RPC endpoints must use two distinct HTTPS origins.");

  const token = EVM_PRODUCTION_NETWORKS[BASE_CHAIN_ID].tokens.usdc;
  const heads = await Promise.all(endpoints.map(async (endpoint) => {
    const [chainId, finalized] = await Promise.all([
      jsonRpc(endpoint, "eth_chainId", [], fetchImpl),
      jsonRpc(endpoint, "eth_getBlockByNumber", ["finalized", false], fetchImpl),
    ]);
    if (typeof chainId !== "string" || !/^0x[0-9a-f]+$/i.test(chainId) || BigInt(chainId) !== BigInt(BASE_CHAIN_ID)) {
      throw new Error("A configured RPC endpoint is not connected to Base Mainnet.");
    }
    if (!/^0x[0-9a-f]+$/i.test(finalized?.number || "") || !/^0x[0-9a-f]{64}$/i.test(finalized?.hash || "")) {
      throw new Error("A configured RPC endpoint did not provide a finalized Base block.");
    }
    return BigInt(finalized.number);
  }));
  const height = heads[0] < heads[1] ? heads[0] : heads[1];
  const block = "0x" + height.toString(16);
  const evidence = await Promise.all(endpoints.map(async (endpoint) => {
    const [anchor, code, decimals] = await Promise.all([
      jsonRpc(endpoint, "eth_getBlockByNumber", [block, false], fetchImpl),
      jsonRpc(endpoint, "eth_getCode", [token.address, block], fetchImpl),
      jsonRpc(endpoint, "eth_call", [{ to: token.address, data: USDC_DECIMALS_SELECTOR }, block], fetchImpl),
    ]);
    if (typeof anchor?.number !== "string" || !/^0x[0-9a-f]+$/i.test(anchor.number) ||
        BigInt(anchor.number) !== height || !/^0x[0-9a-f]{64}$/i.test(anchor?.hash || "")) {
      throw new Error("A configured RPC endpoint did not provide the requested finalized block.");
    }
    if (typeof code !== "string" || !/^0x(?:[0-9a-f]{2})+$/i.test(code) || /^0x0*$/i.test(code)) {
      throw new Error("Native USDC contract bytecode was not found on Base Mainnet.");
    }
    if (typeof decimals !== "string" || !/^0x[0-9a-f]{64}$/i.test(decimals) || BigInt(decimals) !== BigInt(token.decimals)) {
      throw new Error("Native USDC decimals do not match the production network registry.");
    }
    return { anchorHash: anchor.hash.toLowerCase(), tokenDecimals: Number(BigInt(decimals)),
      codeSha256: createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex") };
  }));

  if (evidence.some(item => item.anchorHash !== evidence[0].anchorHash || item.codeSha256 !== evidence[0].codeSha256 ||
      item.tokenDecimals !== token.decimals)) {
    throw new Error("Configured Base RPC endpoints disagree on the finalized block or native USDC code.");
  }

  return {
    ok: true,
    mode: "production",
    productionConfigurationValidated: true,
    paymentsPaused: true,
    paymentIntakeOpen: false,
    chainId: BASE_CHAIN_ID,
    network: EVM_PRODUCTION_NETWORKS[BASE_CHAIN_ID].name,
    nativeUsdcAddress: token.address,
    usdcDecimals: token.decimals,
    rpcOrigins: origins,
    rpcChecks: evidence.length,
    finalizedBlock: height.toString(),
    finalizedBlockHash: evidence[0].anchorHash,
    tokenRuntimeSha256: evidence[0].codeSha256,
    databaseProtocol: dbUrl.protocol,
    requiredConfigurationFieldsPresent: ["DATABASE_URL", "CUSTOMER_TOKEN_HMAC_SECRET", "OPERATIONS_BEARER_TOKEN", "BASE_MAINNET_RPC_URL", "BASE_MAINNET_RPC_FALLBACK_URL"],
    transactionSent: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await preflightBaseProduction();
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(`${String(error?.message || "Production preflight failed.")}\n`);
    process.exitCode = 1;
  }
}
