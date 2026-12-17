import { createHash } from "node:crypto";
import { verifyMessage } from "viem";

export const RECIPIENT_PROOF_TTL_MS = 15 * 60 * 1000;

// The message deliberately grants no token allowance or transaction authority.
export function recipientProofMessage({ name, chainId, tokenAddress, recipient, origins, issuedAt }) {
  if (!Number.isSafeInteger(issuedAt) || issuedAt <= 0) throw new TypeError("Invalid proof timestamp.");
  return "Ajolopeso merchant recipient verification v1\n" + JSON.stringify({
    purpose: "Verify control of the receiving address only. No transfer or approval is authorized.",
    name: name.trim(), chainId, tokenAddress: tokenAddress.toLowerCase(), recipient: recipient.toLowerCase(),
    origins: [...new Set(origins)].sort(), issuedAt, expiresAt: issuedAt + RECIPIENT_PROOF_TTL_MS,
  });
}

export async function verifyRecipientProof(input, proof, now = Date.now()) {
  if (!proof || !Number.isSafeInteger(proof.issuedAt) || proof.issuedAt > now ||
      now >= proof.issuedAt + RECIPIENT_PROOF_TTL_MS || !/^0x[0-9a-f]{130}$/i.test(proof.signature || "")) {
    throw new Error("A current recipient ownership signature is required.");
  }
  const message = recipientProofMessage({ ...input, issuedAt: proof.issuedAt });
  let valid = false;
  try { valid = await verifyMessage({ address: input.recipient, message, signature: proof.signature }); } catch {}
  if (!valid) throw new Error("Recipient ownership signature does not match the merchant configuration.");
  return { messageSha256: createHash("sha256").update(message).digest("hex"), verifiedAt: new Date(now).toISOString() };
}
