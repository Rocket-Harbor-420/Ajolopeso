import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadRuntimeSecretFiles } from "./runtime-secret-files.js";

test("loads explicitly file-backed runtime secrets and strips only terminal newlines", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ajolo-runtime-secrets-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const secretPath = path.join(directory, "hmac");
  await writeFile(secretPath, "stable-hmac-secret\r\n", { mode: 0o600 });
  const env = { CUSTOMER_TOKEN_HMAC_SECRET_FILE: secretPath };

  await loadRuntimeSecretFiles(env);

  assert.equal(env.CUSTOMER_TOKEN_HMAC_SECRET, "stable-hmac-secret");
  assert.equal(Object.hasOwn(env, "CUSTOMER_TOKEN_HMAC_SECRET_FILE"), false);
  assert.equal(await readFile(secretPath, "utf8"), "stable-hmac-secret\r\n");
});

test("webhook worker can load its encryption key from an operator-mounted secret file", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ajolo-webhook-key-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const secretPath = path.join(directory, "webhook-encryption-key");
  const key = Buffer.alloc(32, 23).toString("base64");
  await writeFile(secretPath, `${key}\n`, { mode: 0o600 });
  const env = { WEBHOOK_ENCRYPTION_KEY_FILE: secretPath };
  await loadRuntimeSecretFiles(env);
  assert.equal(env.WEBHOOK_ENCRYPTION_KEY, key);
  assert.equal(Object.hasOwn(env, "WEBHOOK_ENCRYPTION_KEY_FILE"), false);
});

test("rejects ambiguous direct value and file configuration without exposing either", async () => {
  const env = {
    OPERATIONS_BEARER_TOKEN: "do-not-print-this",
    OPERATIONS_BEARER_TOKEN_FILE: "also-do-not-print-this-path",
  };

  await assert.rejects(loadRuntimeSecretFiles(env), (error) => {
    assert.equal(error.message, "Configure either OPERATIONS_BEARER_TOKEN or OPERATIONS_BEARER_TOKEN_FILE, not both.");
    assert.equal(error.message.includes("do-not-print-this"), false);
    return true;
  });
});

test("rejects unreadable and whitespace-only secret files with sanitized errors", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ajolo-runtime-secrets-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const emptyPath = path.join(directory, "empty");
  await writeFile(emptyPath, " \r\n\t\n", { mode: 0o600 });

  await assert.rejects(
    loadRuntimeSecretFiles({ DATABASE_URL_FILE: path.join(directory, "missing") }),
    { message: "Unable to read DATABASE_URL_FILE." },
  );
  await assert.rejects(
    loadRuntimeSecretFiles({ DATABASE_URL_FILE: emptyPath }),
    { message: "DATABASE_URL_FILE is empty." },
  );
});

test("ignores unrelated file variables", async () => {
  const env = { UNRELATED_SECRET_FILE: "not-read" };
  assert.equal(await loadRuntimeSecretFiles(env), env);
  assert.deepEqual(env, { UNRELATED_SECRET_FILE: "not-read" });
});
