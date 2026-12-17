import { readFile } from "node:fs/promises";
import { recipientProofMessage, RECIPIENT_PROOF_TTL_MS } from "../server/merchant-recipient-proof.js";

if (!process.argv[2]) throw new Error("Pass a merchant configuration JSON file.");
const input = JSON.parse(await readFile(process.argv[2], "utf8"));
const issuedAt = Date.now();
console.log(JSON.stringify({ issuedAt, expiresAt: issuedAt + RECIPIENT_PROOF_TTL_MS,
  message: recipientProofMessage({ ...input, issuedAt }) }, null, 2));
