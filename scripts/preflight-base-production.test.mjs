import assert from "node:assert/strict";
import test from "node:test";
import { preflightBaseProduction } from "./preflight-base-production.mjs";

const token = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const values = Object.freeze({
  database_url: "postgresql://merchant:private@db.example/ajopeso?sslmode=verify-full",
  customer_token_hmac_secret: "hmac-secret-which-is-at-least-32-bytes-long",
  operations_bearer_token: "operations-secret-which-is-at-least-32-bytes-long",
  base_mainnet_rpc_url: "https://base-a.example/rpc?key=private-a",
  base_mainnet_rpc_fallback_url: "https://base-b.example/rpc?key=private-b",
});
const env = () => ({
  PAYMENT_MODE: "production",
  PRODUCTION_PAYMENTS_ENABLED: "true",
  PAYMENTS_PAUSED: "true",
  PG_SSL: "verify",
  MIN_CONFIRMATIONS: "12",
  DATABASE_URL_FILE: "/secrets/database_url",
  CUSTOMER_TOKEN_HMAC_SECRET_FILE: "/secrets/customer_token_hmac_secret",
  OPERATIONS_BEARER_TOKEN_FILE: "/secrets/operations_bearer_token",
  BASE_MAINNET_RPC_URL_FILE: "/secrets/base_mainnet_rpc_url",
  BASE_MAINNET_RPC_FALLBACK_URL_FILE: "/secrets/base_mainnet_rpc_fallback_url",
});
const readSecretFile = async (filePath) => {
  const key = filePath.split("/").at(-1);
  if (!(key in values)) throw new Error("missing");
  return values[key];
};

function rpcFetch({ chainId = "0x2105", code = "0x6001600055", decimals = "0x" + "0".repeat(63) + "6",
  anchorHash = "0x" + "11".repeat(32), secondCode, secondAnchorHash } = {}) {
  return async (url, init) => {
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    const { id, method, params } = JSON.parse(init.body);
    const second = url.includes("base-b.example");
    if (method === "eth_getCode" || method === "eth_call") assert.equal(params.at(-1), "0x64");
    const result = {
      eth_chainId: chainId,
      eth_getBlockByNumber: { number: params[0] === "finalized" ? "0x64" : params[0],
        hash: second && secondAnchorHash ? secondAnchorHash : anchorHash },
      eth_getCode: second && secondCode ? secondCode : code,
      eth_call: decimals,
    }[method];
    assert.notEqual(result, undefined, `unexpected RPC method ${method}`);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
  };
}

test("Base production preflight validates required inputs and two Base/native-USDC RPCs while paused", async () => {
  const result = await preflightBaseProduction({ env: env(), readSecretFile, fetchImpl: rpcFetch() });
  assert.equal(result.ok, true);
  assert.equal(result.chainId, 8453);
  assert.equal(result.nativeUsdcAddress, token);
  assert.equal(result.productionConfigurationValidated, true);
  assert.equal(result.paymentsPaused, true);
  assert.equal(result.paymentIntakeOpen, false);
  assert.equal(result.transactionSent, false);
  assert.equal(result.finalizedBlock, "100");
  assert.equal(result.finalizedBlockHash, "0x" + "11".repeat(32));
  assert.match(result.tokenRuntimeSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(result.rpcOrigins, ["https://base-a.example", "https://base-b.example"]);
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes("private-a"), false);
  assert.equal(serialized.includes("private-b"), false);
  assert.equal(serialized.includes("operations-secret"), false);
});

test("preflight refuses production flags that could open intake", async () => {
  await assert.rejects(
    preflightBaseProduction({ env: { ...env(), PAYMENTS_PAUSED: "false" }, readSecretFile, fetchImpl: rpcFetch() }),
    /PAYMENTS_PAUSED must be true/,
  );
  await assert.rejects(
    preflightBaseProduction({ env: { ...env(), PRODUCTION_PAYMENTS_ENABLED: "false" }, readSecretFile, fetchImpl: rpcFetch() }),
    /PRODUCTION_PAYMENTS_ENABLED must explicitly be true/,
  );
});

test("preflight rejects an endpoint on the wrong chain, missing token bytecode, or wrong USDC decimals", async () => {
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile, fetchImpl: rpcFetch({ chainId: "0x1" }) }), /not connected to Base Mainnet/);
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile, fetchImpl: rpcFetch({ code: "0x" }) }), /bytecode was not found/);
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile, fetchImpl: rpcFetch({ decimals: "0x" + "0".repeat(63) + "8" }) }), /decimals do not match/);
});

test("preflight rejects disagreement on the finalized block or token bytecode", async () => {
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile,
    fetchImpl: rpcFetch({ secondAnchorHash: "0x" + "22".repeat(32) }) }), /disagree on the finalized block/);
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile,
    fetchImpl: rpcFetch({ secondCode: "0x6002600055" }) }), /disagree on the finalized block/);
});

test("preflight refuses weak secrets and database TLS disable", async () => {
  const weakRead = async (filePath) => filePath.endsWith("customer_token_hmac_secret") ? "too-short" : readSecretFile(filePath);
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile: weakRead, fetchImpl: rpcFetch() }), /CUSTOMER_TOKEN_HMAC_SECRET must contain at least 32 bytes/);
  const noTlsRead = async (filePath) => filePath.endsWith("database_url") ? "postgresql://u:p@db.example/db?sslmode=disable" : readSecretFile(filePath);
  await assert.rejects(preflightBaseProduction({ env: env(), readSecretFile: noTlsRead, fetchImpl: rpcFetch() }), /sslmode must be verify-full/);
});
