import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { pathToFileURL } from "node:url";

const FORMAT = "ajolopeso-portable-recovery-v1";
const KEYS = ["OPERATIONS_BEARER_TOKEN", "CUSTOMER_TOKEN_HMAC_SECRET", "RATE_LIMIT_HMAC_SECRET", "BACKUP_ENCRYPTION_KEY"];
function validateSecrets(value) {
  if (!value || Object.keys(value).length !== KEYS.length || KEYS.some(k => typeof value[k] !== "string" || value[k].length < 32 || value[k].length > 4096) ||
      !/^[A-Za-z0-9_-]{43}$/.test(value.BACKUP_ENCRYPTION_KEY)) throw Error("invalid_recovery_bundle");
}
function derive(passphrase, salt) {
  if (typeof passphrase !== "string" || passphrase.length < 16 || passphrase.length > 1024) throw Error("invalid_passphrase");
  return scryptSync(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}
export function sealRecovery(secrets, passphrase) {
  validateSecrets(secrets);
  const salt = randomBytes(16), iv = randomBytes(12), key = derive(passphrase, salt);
  const plaintext = Buffer.from(JSON.stringify(secrets));
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(FORMAT));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return { format: FORMAT, kdf: "scrypt-32768-8-1", cipher: "aes-256-gcm", salt: salt.toString("base64url"),
      iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), ciphertext: ciphertext.toString("base64url") };
  } finally { key.fill(0); plaintext.fill(0); }
}
export function openRecovery(envelope, passphrase) {
  const encoded = (v, n) => typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v) && Buffer.from(v, "base64url").length === n;
  if (!envelope || envelope.format !== FORMAT || envelope.kdf !== "scrypt-32768-8-1" || envelope.cipher !== "aes-256-gcm" ||
      !encoded(envelope.salt, 16) || !encoded(envelope.iv, 12) || !encoded(envelope.tag, 16) ||
      typeof envelope.ciphertext !== "string" || !/^[A-Za-z0-9_-]+$/.test(envelope.ciphertext) || envelope.ciphertext.length > 24000) throw Error("invalid_envelope");
  const key = derive(passphrase, Buffer.from(envelope.salt, "base64url"));
  let plaintext;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64url"));
    decipher.setAAD(Buffer.from(FORMAT));
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64url"));
    plaintext = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64url")), decipher.final()]);
    const secrets = JSON.parse(plaintext.toString("utf8"));
    validateSecrets(secrets);
    return secrets;
  } catch { throw Error("recovery_authentication_failed"); }
  finally { key.fill(0); plaintext?.fill(0); }
}

// Internal IPC only. The PowerShell wrapper captures open output in memory and
// writes DPAPI ciphertext. Never run open with a terminal as its output.
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.stdout.isTTY || !["seal", "open"].includes(process.argv[2])) throw Error();
    let input = "";
    for await (const chunk of process.stdin) { input += chunk.toString("utf8"); if (input.length > 65536) throw Error(); }
    const request = JSON.parse(input.replace(/^\uFEFF/, ""));
    const result = process.argv[2] === "seal" ? sealRecovery(request.secrets, request.passphrase) : openRecovery(request.envelope, request.passphrase);
    process.stdout.write(JSON.stringify(result));
  } catch { process.stderr.write("Recovery operation failed.\n"); process.exitCode = 1; }
}
