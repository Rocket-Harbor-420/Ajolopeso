import { createHash } from "node:crypto";
import { createAjolopesoCheckout } from "../../connectors/node-checkout.mjs";

// Server-only seam. Authenticate the merchant and obtain an approved quote first.
export function medusaOrderIdempotencyKey(storeId, orderId) {
  for (const [label, value] of [["storeId", storeId], ["orderId", orderId]]) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
      throw new TypeError(label + " must be a non-personal identifier.");
    }
  }
  return "medusa:" + createHash("sha256").update(JSON.stringify([storeId, orderId])).digest("hex");
}

export async function createMedusaOrderCheckout({
  storeId, orderId, quote, apiOrigin, checkoutOrigin, merchantApiKey,
  expectedPayer = null, ttlSeconds = 900, fetchImpl = globalThis.fetch,
}) {
  const idempotencyKey = medusaOrderIdempotencyKey(storeId, orderId);
  if (!quote || quote.asset !== "USDC" || quote.chainId !== 8453 ||
      quote.approved !== true || typeof quote.amountAtomic !== "string" ||
      !/^[1-9][0-9]*$/.test(quote.amountAtomic)) {
    throw new TypeError("An approved Base native USDC quote in atomic units is required.");
  }
  return createAjolopesoCheckout({
    apiOrigin, checkoutOrigin, merchantApiKey, expectedPayer, ttlSeconds, fetchImpl,
    amountAtomic: quote.amountAtomic, idempotencyKey,
  });
}
