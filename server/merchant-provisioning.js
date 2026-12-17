import { createHash, randomBytes, randomUUID } from "node:crypto";
import { EVM_TESTNETS } from "../sdk/evm-testnets.js";
import { getProductionPaymentNetworks, getEvmPaymentNetwork, isTokenAllowedForNetwork } from "../sdk/evm-payment-networks.js";
import { verifyRecipientProof } from "./merchant-recipient-proof.js";

function address(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw new TypeError(`${label} must be a 20-byte EVM address.`);
  return value.toLowerCase();
}

function parseOrigins(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 20) throw new TypeError("origins must contain 1–20 exact HTTPS origins.");
  return values.map((value) => {
    let parsed;
    try { parsed = new URL(value); } catch { throw new TypeError("Each origin must be an exact HTTPS origin."); }
    if (parsed.protocol !== "https:" || parsed.origin !== value) throw new TypeError("Each origin must be an exact HTTPS origin.");
    return parsed.origin;
  });
}

export async function provisionMerchant({ pool, name, chainId, tokenAddress, tokenSymbol, tokenDecimals, recipient, origins, recipientProof, environment, productionPaymentsEnabled = false, arcPaymentsEnabled = false }) {
  const merchantName = typeof name === "string" ? name.trim() : "";
  if (!merchantName || merchantName.length > 120) throw new TypeError("name must contain 1–120 characters.");
  if (!Number.isSafeInteger(chainId)) throw new TypeError("chainId must be an integer.");
  if (!pool || typeof pool.query !== "function") throw new TypeError("A PostgreSQL-compatible pool is required.");
  if (!new Set(["testnet", "production"]).has(environment)) throw new TypeError("environment must be explicitly testnet or production.");
  if (environment === "production" && productionPaymentsEnabled !== true) throw new Error("Production merchant setup requires PAYMENT_MODE=production and PRODUCTION_PAYMENTS_ENABLED=true.");
  const networkRegistry = environment === "production" ? getProductionPaymentNetworks({ arcEnabled: arcPaymentsEnabled }) : EVM_TESTNETS;
  let network;
  try { network = getEvmPaymentNetwork(chainId, networkRegistry); } catch {
    throw new TypeError(`chainId is not enabled for the explicit ${environment} environment.`);
  }
  const token = address(tokenAddress, "tokenAddress");
  if (!isTokenAllowedForNetwork(token, network)) throw new TypeError("tokenAddress is not allowlisted for the selected network.");
  const canonicalToken = Object.values(network.tokens || {}).find((entry) => entry.address.toLowerCase() === token);
  let displaySymbol = tokenSymbol;
  let displayDecimals = tokenDecimals;
  if (canonicalToken) {
    if ((displaySymbol !== undefined && displaySymbol !== canonicalToken.symbol)
      || (displayDecimals !== undefined && displayDecimals !== canonicalToken.decimals)) {
      throw new TypeError("Token display metadata must match the allowlisted production token.");
    }
    displaySymbol = canonicalToken.symbol;
    displayDecimals = canonicalToken.decimals;
  } else {
    if (typeof displaySymbol !== "string" || !/^[A-Za-z0-9._-]{1,12}$/.test(displaySymbol)) {
      throw new TypeError("Testnet tokenSymbol must be 1–12 safe characters.");
    }
    if (!Number.isInteger(displayDecimals) || displayDecimals < 0 || displayDecimals > 36) {
      throw new TypeError("Testnet tokenDecimals must be an integer from 0 to 36.");
    }
  }
  const treasury = address(recipient, "recipient");
  if (treasury === `0x${"0".repeat(40)}`) throw new TypeError("recipient must not be the zero address.");
  const allowedOrigins = parseOrigins(origins);
  const proof = environment === "production" ? await verifyRecipientProof({
    name: merchantName, chainId, tokenAddress: token, recipient: treasury, origins: allowedOrigins,
  }, recipientProof) : null;
  const apiKey = `ajop_${randomBytes(32).toString("base64url")}`;
  const apiKeyHash = createHash("sha256").update(apiKey, "utf8").digest("hex");
  const id = randomUUID();
  await pool.query(
    `INSERT INTO ajolopeso.merchants
       (id, name, api_key_sha256, chain_id, token_address, token_symbol, token_decimals, recipient, allowed_origins,
        recipient_proof_sha256, recipient_verified_at, recipient_verified_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, merchantName, apiKeyHash, chainId, token, displaySymbol, displayDecimals, treasury, allowedOrigins,
      proof?.messageSha256 ?? null, proof?.verifiedAt ?? null, proof ? treasury : null],
  );
  return { merchantId: id, name: merchantName, chainId, network: network.name, environment, tokenSymbol: displaySymbol, tokenDecimals: displayDecimals, apiKey };
}
