import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { sealRecovery, openRecovery } from "./portable-merchant-recovery.mjs";

const secret = () => randomBytes(32).toString("base64url");
const bundle = { OPERATIONS_BEARER_TOKEN: secret(), CUSTOMER_TOKEN_HMAC_SECRET: secret(),
  RATE_LIMIT_HMAC_SECRET: secret(), BACKUP_ENCRYPTION_KEY: secret() };
const pass = "synthetic-test-passphrase-only";
test("portable recovery round trip uses fresh salt and authenticated encryption", () => {
  const a = sealRecovery(bundle, pass), b = sealRecovery(bundle, pass);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.ciphertext, b.ciphertext);
  assert.ok(!JSON.stringify(a).includes(bundle.BACKUP_ENCRYPTION_KEY));
  assert.deepEqual(openRecovery(a, pass), bundle);
});
test("rejects wrong passphrase, tampering, incomplete bundles and weak passphrases", () => {
  const envelope = sealRecovery(bundle, pass);
  assert.throws(() => openRecovery(envelope, "another-long-passphrase"), /authentication/);
  const tag = (envelope.tag[0] === "A" ? "B" : "A") + envelope.tag.slice(1);
  assert.throws(() => openRecovery({ ...envelope, tag }, pass), /authentication/);
  assert.throws(() => sealRecovery({ ...bundle, EXTRA: "unexpected" }, pass), /invalid_recovery/);
  assert.throws(() => sealRecovery(bundle, "short"), /invalid_passphrase/);
});
