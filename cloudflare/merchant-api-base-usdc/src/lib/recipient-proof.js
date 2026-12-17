import { verifyMessage } from "./verify-message-bundle.js";

export const RECIPIENT_PROOF_TTL_MS = 15 * 60 * 1000;
export function recipientProofMessage({ name, chainId, tokenAddress, recipient, origins, issuedAt }) {
  if (!Number.isSafeInteger(issuedAt) || issuedAt <= 0) throw new TypeError("Invalid proof timestamp.");
  return "Ajolopeso merchant recipient verification v1\n" + JSON.stringify({
    purpose: "Verify control of the receiving address only. No transfer or approval is authorized.",
    name: name.trim(), chainId, tokenAddress: tokenAddress.toLowerCase(), recipient: recipient.toLowerCase(),
    origins: [...new Set(origins)].sort(), issuedAt, expiresAt: issuedAt + RECIPIENT_PROOF_TTL_MS,
  });
}

export async function verifyRecipientSignature(config, proof, now = Date.now()) {
  if (!proof || !Number.isSafeInteger(proof.issuedAt) || proof.issuedAt > now ||
      now >= proof.issuedAt + RECIPIENT_PROOF_TTL_MS || !/^0x[0-9a-f]{130}$/i.test(proof.signature || "")) return null;
  const message = recipientProofMessage({ ...config, issuedAt: proof.issuedAt });
  try { return await verifyMessage({ address: config.recipient, message, signature: proof.signature }) ? message : null; }
  catch { return null; }
}
