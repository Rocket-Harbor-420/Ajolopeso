import assert from "node:assert/strict";
import test from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { recipientProofMessage, verifyRecipientProof, RECIPIENT_PROOF_TTL_MS } from "./merchant-recipient-proof.js";
import { provisionMerchant } from "./merchant-provisioning.js";
import { EVM_PRODUCTION_NETWORKS } from "../sdk/evm-payment-networks.js";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

// Public, deterministic test key. Never use it for funds.
const account = privateKeyToAccount(`0x${"42".repeat(32)}`);
const config = { name: "Test merchant", chainId: 8453, tokenAddress: EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address,
  recipient: account.address, origins: ["https://shop.example"] };

test("recipient proof binds the address, chain, token, name, origins and expiry", async () => {
  const issuedAt = Date.now();
  const signature = await account.signMessage({ message: recipientProofMessage({ ...config, issuedAt }) });
  const proof = { issuedAt, signature };
  const verified = await verifyRecipientProof(config, proof, issuedAt);
  assert.match(verified.messageSha256, /^[0-9a-f]{64}$/);
  for (const changed of [{ name: "Other" }, { chainId: 137 }, { tokenAddress: `0x${"1".repeat(40)}` },
    { recipient: `0x${"2".repeat(40)}` }, { origins: ["https://other.example"] }]) {
    await assert.rejects(verifyRecipientProof({ ...config, ...changed }, proof, issuedAt));
  }
  await assert.rejects(verifyRecipientProof(config, proof, issuedAt + RECIPIENT_PROOF_TTL_MS));
  await assert.rejects(verifyRecipientProof(config, proof, issuedAt - 1));
});

test("production provisioning records a verified address and never writes without proof", async () => {
  const writes = [];
  const pool = { query: async (...args) => { writes.push(args); } };
  const input = { ...config, pool, environment: "production", productionPaymentsEnabled: true };
  await assert.rejects(provisionMerchant(input), /ownership signature/);
  assert.equal(writes.length, 0);
  const issuedAt = Date.now();
  const signature = await account.signMessage({ message: recipientProofMessage({ ...config, issuedAt }) });
  await provisionMerchant({ ...input, recipientProof: { issuedAt, signature } });
  assert.equal(writes.length, 1);
  assert.match(writes[0][1][9], /^[0-9a-f]{64}$/);
  assert.equal(writes[0][1][11], account.address.toLowerCase());
});

test("recipient proof migration preserves unverified existing merchants and is repeatable", async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE SCHEMA ajolopeso; CREATE TABLE ajolopeso.merchants (id text PRIMARY KEY); INSERT INTO ajolopeso.merchants VALUES ('existing');");
    const migration = await readFile(new URL("../schema/merchant-recipient-proof-migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const { rows } = await db.query("SELECT recipient_verified_at, recipient_verified_address FROM ajolopeso.merchants WHERE id='existing'");
    assert.equal(rows[0].recipient_verified_at, null);
    assert.equal(rows[0].recipient_verified_address, null);
  } finally { await db.close(); }
});
