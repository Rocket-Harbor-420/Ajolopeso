import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { privateKeyToAccount } from "viem/accounts";
import { encodeTransfer } from "../sdk/ajolopeso-pay.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { ARC_USDC_SYSTEM_EMITTER } from "../sdk/arc-usdc-inspector.js";
import { paymentAuthorizationMessage } from "../sdk/payment-authorization.js";
import { EVM_ARC_PRODUCTION_NETWORK } from "../sdk/evm-payment-networks.js";
import { createMerchantApi } from "./merchant-api.js";
import { createPostgresStore } from "./postgres-store.js";
import { resolvePaymentRuntimeConfig } from "./payment-runtime-config.js";

// Synthetic fixtures only. No wallet or network transaction is sent.
test("opt-in Arc production orders reconcile once and migrations remain repeatable", async () => {
  const db = new PGlite();
  try {
    const migrations = ["merchant-postgres.sql", "merchant-multitestnet-migration.sql", "merchant-base-production-migration.sql",
      "merchant-token-metadata-migration.sql", "merchant-webhook-management-migration.sql", "merchant-session-management-migration.sql",
      "merchant-refunds-migration.sql", "merchant-api-key-rotation-migration.sql", "merchant-access-keys-migration.sql",
      "merchant-global-payment-pause-migration.sql", "merchant-api-rate-limits-migration.sql", "merchant-base-router-migration.sql"];
    for (const file of migrations) await db.exec(await readFile(new URL(`../schema/${file}`, import.meta.url), "utf8"));
    const pool = { query: (...args) => db.query(...args), connect: async () => ({ query: (...args) => db.query(...args), release() {} }) };
    const key = `ajop_${"p".repeat(43)}`, ops = `ops_${"o".repeat(40)}`;
    const recipient = "0x2222222222222222222222222222222222222222";
    const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
    const payer = account.address.toLowerCase(), token = EVM_ARC_PRODUCTION_NETWORK.tokens.usdc.address;
    const hash = `0x${"a".repeat(64)}`, blockHash = `0x${"b".repeat(64)}`, amount = "2500000";
    const origin = "https://merchant.example";
    await db.query(`INSERT INTO ajolopeso.merchants (id,name,api_key_sha256,chain_id,token_address,token_symbol,token_decimals,recipient,allowed_origins)
      VALUES ($1,$2,$3,5042,$4,'USDC',6,$5,$6)`, ["arc-fixture", "Arc fixture", createHash("sha256").update(key).digest("hex"), token, recipient, [origin]]);
    await db.query("UPDATE ajolopeso.merchants SET recipient_verified_address=$1, recipient_verified_at=now() WHERE id='arc-fixture'", [recipient]);
    const runtime = resolvePaymentRuntimeConfig({ PAYMENT_MODE: "production", PRODUCTION_PAYMENTS_ENABLED: "true", MIN_CONFIRMATIONS: "2",
      BASE_MAINNET_RPC_URL: "https://base-a.example", BASE_MAINNET_RPC_FALLBACK_URL: "https://base-b.example",
      ARC_PRODUCTION_PAYMENTS_ENABLED: "true", ARC_MAINNET_RPC_URL: "https://arc-a.example", ARC_MAINNET_RPC_FALLBACK_URL: "https://arc-b.example" });
    let finalized = false;
    const topic = value => `0x${value.slice(2).padStart(64, "0")}`;
    const api = createMerchantApi({ store: createPostgresStore(pool), networkRegistry: runtime.networkRegistry, rpcUrls: runtime.rpcUrls,
      paymentMode: "production", paymentsPaused: true, operationsBearerToken: ops, minConfirmations: 2,
      customerTokenSecret: "test-only-customer-token-secret-at-least-32-bytes", fetchImpl: async (url, init) => {
        assert.match(String(url), /^https:\/\/(?:arc|base)-[ab]\.example/);
        const { id, method, params } = JSON.parse(init.body);
        if (method === "eth_getTransactionByHash" || method === "eth_getTransactionReceipt") {
          assert.match(String(url), /^https:\/\/arc-[ab]\.example/);
        }
        const result = method === "eth_chainId" ? (String(url).includes("base-") ? "0x2105" : "0x13b2")
          : method === "eth_getCode" ? "0x6001"
          : method === "eth_call" ? "0x06"
          : method === "eth_getTransactionByHash" ? { hash, blockHash, from: payer, to: token, value: "0x0", input: encodeTransfer(recipient, BigInt(amount)) }
          : method === "eth_getTransactionReceipt" ? { transactionHash: hash, blockHash, blockNumber: "0x64", status: "0x1", logs: [
            { address: token, topics: [TRANSFER_TOPIC, topic(payer), topic(recipient)], data: `0x${BigInt(amount).toString(16).padStart(64, "0")}`, logIndex: "0x2" },
            { address: ARC_USDC_SYSTEM_EMITTER, topics: [TRANSFER_TOPIC, topic(payer), topic(recipient)], data: `0x${(BigInt(amount) * 10n ** 12n).toString(16).padStart(64, "0")}`, logIndex: "0x1", transactionHash: hash }] }
          : method === "eth_getBlockByNumber" && params[0] === "latest" ? { number: "0x80", hash: blockHash }
          : method === "eth_getBlockByNumber" && params[0] === "finalized" ? { number: finalized ? "0x64" : "0x63", hash: blockHash }
          : method === "eth_getBlockByNumber" && params[0] === "0x64" ? { number: "0x64", hash: blockHash, timestamp: `0x${Math.floor(Date.now()/1000).toString(16)}` }
          : undefined;
        if (result === undefined) throw Error("unexpected fixture RPC");
        return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }));
      } });
    const post = (path, bearer, body, extra = {}) => api(new Request(`https://api.example${path}`, { method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", ...extra }, body: JSON.stringify(body) }));
    assert.equal((await post("/v1/operations/payment-intake", ops, { paused: false })).status, 200);
    assert.equal((await post("/v1/merchant/orders", key, { amountAtomic: amount }, { "idempotency-key": "arc-fixture-00001" })).status, 400);
    const create = suffix => post("/v1/merchant/orders", key, { amountAtomic: amount, expectedPayer: payer }, { "idempotency-key": `arc-fixture-${suffix}` });
    const firstResponse = await create("00002"); assert.equal(firstResponse.status, 201);
    const first = await firstResponse.json();
    const second = await (await create("00003")).json();
    const submit = async order => post(`/v1/public/orders/${order.id}/transactions`, order.customerToken,
      { transactionHash: hash, payerAuthorization: await account.signMessage({ message: paymentAuthorizationMessage(order, hash) }) }, { origin });
    assert.equal((await submit(first)).status, 202);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM ajolopeso.payment_transaction_claims")).rows[0].n, 0);
    finalized = true;
    assert.equal((await submit(first)).status, 200);
    assert.equal((await submit(second)).status, 409);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM ajolopeso.payment_transaction_claims")).rows[0].n, 1);
    // The migration must remain safe on a database already containing Arc rows.
    for (const file of ["merchant-multitestnet-migration.sql", "merchant-base-production-migration.sql"]) {
      await db.exec(await readFile(new URL(`../schema/${file}`, import.meta.url), "utf8"));
    }
    assert.equal((await db.query("SELECT status FROM ajolopeso.orders WHERE id=$1", [first.id])).rows[0].status, "confirmed");
  } finally { await db.close(); }
});
