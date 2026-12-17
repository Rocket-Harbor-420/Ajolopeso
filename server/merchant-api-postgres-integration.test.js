import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { encodeTransfer } from "../sdk/ajolopeso-pay.js";
import { TRANSFER_TOPIC } from "../sdk/merchant-verifier.js";
import { createMerchantApi } from "./merchant-api.js";
import { createPostgresStore } from "./postgres-store.js";

const merchantKey = `ajop_${"p".repeat(43)}`;
const tokenAddress = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const payer = "0x3333333333333333333333333333333333333333";
const transactionHash = `0x${"a".repeat(64)}`;
const shopOrigin = "https://merchant.example";
const amountAtomic = "2500000";

function apiRequest(path, { method = "GET", headers = {}, body } = {}) {
  return new Request(`https://merchant-api.example${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("PostgreSQL-backed merchant API creates, verifies, reconciles and exports a testnet order end to end", async () => {
  const db = new PGlite();
  try {
    const baseSchema = await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8");
    await db.exec(baseSchema);
    for (const filename of [
      "merchant-multitestnet-migration.sql",
      "merchant-base-production-migration.sql",
      "merchant-token-metadata-migration.sql",
      "merchant-webhook-management-migration.sql",
      "merchant-session-management-migration.sql",
      "merchant-refunds-migration.sql",
      "merchant-api-key-rotation-migration.sql",
      "merchant-access-keys-migration.sql",
      "merchant-global-payment-pause-migration.sql",
      "merchant-api-rate-limits-migration.sql", "merchant-base-router-migration.sql",
    ]) {
      const migration = await readFile(new URL(`../schema/${filename}`, import.meta.url), "utf8");
      await db.exec(migration);
    }

    const pool = {
      query: (...args) => db.query(...args),
      connect: async () => ({ query: (...args) => db.query(...args), release() {} }),
    };
    const apiKeyHash = createHash("sha256").update(merchantKey).digest("hex");
    await pool.query(
      `INSERT INTO ajolopeso.merchants
         (id, name, api_key_sha256, chain_id, token_address, token_symbol, token_decimals, recipient, allowed_origins)
       VALUES ($1, $2, $3, 421614, $4, 'TST', 6, $5, $6)`,
      ["e2e-merchant", "Integration merchant", apiKeyHash, tokenAddress, recipient, [shopOrigin]],
    );

    const topicAddress = value => `0x${value.slice(2).padStart(64, "0")}`;
    const amount = BigInt(amountAtomic);
    const tx = {
      hash: transactionHash,
      from: payer,
      to: tokenAddress,
      value: "0x0",
      input: encodeTransfer(recipient, amount),
    };
    const receipt = {
      transactionHash,
      blockNumber: "0x20",
      status: "0x1",
      logs: [{
        address: tokenAddress,
        topics: [TRANSFER_TOPIC, topicAddress(payer), topicAddress(recipient)],
        data: `0x${amount.toString(16).padStart(64, "0")}`,
      }],
    };
    const rpcResults = {
      eth_chainId: "0x66eee",
      eth_getTransactionByHash: tx,
      eth_getTransactionReceipt: receipt,
      eth_blockNumber: "0x21",
    };
    const api = createMerchantApi({
      store: createPostgresStore(pool),
      rpcUrl: "https://arb-sepolia-rpc.example",
      customerTokenSecret: "test-only-customer-token-secret-at-least-32-bytes",
      operationsBearerToken: `ops_${"o".repeat(40)}`,
      fetchImpl: async (_url, init) => {
        const { id, method } = JSON.parse(init.body);
        return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: rpcResults[method] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });

    const createdResponse = await api(apiRequest("/v1/merchant/orders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${merchantKey}`,
        "content-type": "application/json",
        "idempotency-key": "integration-order-0001",
      },
      body: { amountAtomic, expectedPayer: payer },
    }));
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.environment, "testnet");
    assert.equal(created.chainId, 421614);
    assert.equal(created.amountAtomic, amountAtomic);
    assert.match(created.customerToken, /^[A-Za-z0-9_-]{43}$/);

    const paymentResponse = await api(apiRequest(`/v1/public/orders/${created.id}/transactions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${created.customerToken}`,
        "content-type": "application/json",
        origin: shopOrigin,
      },
      body: { transactionHash },
    }));
    assert.equal(paymentResponse.status, 200);
    assert.equal((await paymentResponse.json()).state, "confirmed");

    const stored = await pool.query("SELECT status, transaction_hash, payer_address, confirmed_block FROM ajolopeso.orders WHERE id = $1", [created.id]);
    assert.deepEqual(stored.rows, [{
      status: "confirmed",
      transaction_hash: transactionHash,
      payer_address: payer,
      confirmed_block: "32",
    }]);

    const exportResponse = await api(apiRequest("/v1/merchant/orders?format=csv", {
      headers: { authorization: `Bearer ${merchantKey}` },
    }));
    assert.equal(exportResponse.status, 200);
    assert.match(await exportResponse.text(), new RegExp(`${created.id}.*confirmed.*421614`));

    const secondOrderResponse = await api(apiRequest("/v1/merchant/orders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${merchantKey}`,
        "content-type": "application/json",
        "idempotency-key": "integration-order-0002",
      },
      body: { amountAtomic, expectedPayer: payer },
    }));
    assert.equal(secondOrderResponse.status, 201);
    const secondOrder = await secondOrderResponse.json();
    const duplicateHashResponse = await api(apiRequest(`/v1/public/orders/${secondOrder.id}/transactions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${secondOrder.customerToken}`,
        "content-type": "application/json",
        origin: shopOrigin,
      },
      body: { transactionHash },
    }));
    assert.equal(duplicateHashResponse.status, 409);
    assert.equal((await duplicateHashResponse.json()).error, "transaction_already_claimed");
    const secondOrderStored = await pool.query("SELECT status, transaction_hash FROM ajolopeso.orders WHERE id = $1", [secondOrder.id]);
    assert.deepEqual(secondOrderStored.rows, [{ status: "pending", transaction_hash: null }]);

    const thirdOrderResponse = await api(apiRequest("/v1/merchant/orders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${merchantKey}`,
        "content-type": "application/json",
        "idempotency-key": "integration-order-0003",
      },
      body: { amountAtomic, expectedPayer: payer },
    }));
    assert.equal(thirdOrderResponse.status, 201);
    const thirdOrder = await thirdOrderResponse.json();
    const pauseResponse = await api(apiRequest("/v1/operations/payment-intake", {
      method: "POST",
      headers: { authorization: `Bearer ops_${"o".repeat(40)}`, "content-type": "application/json" },
      body: { paused: true },
    }));
    assert.equal(pauseResponse.status, 200);
    const restartedApi = createMerchantApi({
      store: createPostgresStore(pool),
      rpcUrl: "https://arb-sepolia-rpc.example",
      customerTokenSecret: "test-only-customer-token-secret-at-least-32-bytes",
      operationsBearerToken: `ops_${"o".repeat(40)}`,
      fetchImpl: async (_url, init) => {
        const { id, method } = JSON.parse(init.body);
        return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: rpcResults[method] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });
    const persistedPause = await restartedApi(apiRequest("/v1/operations/payment-intake", {
      headers: { authorization: `Bearer ops_${"o".repeat(40)}` },
    }));
    assert.deepEqual(await persistedPause.json(), { paused: true });

    const newHash = `0x${"b".repeat(64)}`;
    const resumedTx = { ...tx, hash: newHash };
    const resumedReceipt = { ...receipt, transactionHash: newHash, blockNumber: "0x20" };
    rpcResults.eth_getTransactionByHash = resumedTx;
    rpcResults.eth_getTransactionReceipt = resumedReceipt;
    const alreadyBroadcastResponse = await restartedApi(apiRequest(`/v1/public/orders/${thirdOrder.id}/transactions`, {
      method: "POST",
      headers: { authorization: `Bearer ${thirdOrder.customerToken}`, "content-type": "application/json", origin: shopOrigin },
      body: { transactionHash: newHash },
    }));
    assert.equal(alreadyBroadcastResponse.status, 200, await alreadyBroadcastResponse.clone().text());
    assert.equal((await alreadyBroadcastResponse.json()).state, "confirmed");

    const rejectedNewOrder = await restartedApi(apiRequest("/v1/merchant/orders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${merchantKey}`,
        "content-type": "application/json",
        "idempotency-key": "integration-order-0004",
      },
      body: { amountAtomic, expectedPayer: payer },
    }));
    assert.equal(rejectedNewOrder.status, 503);
    assert.equal((await rejectedNewOrder.json()).error, "payments_paused");
  } finally {
    await db.close();
  }
});
