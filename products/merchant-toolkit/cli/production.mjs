import { createProductionMerchantClient } from "../../../sdk/merchant-production.js";

const [command, orderId] = process.argv.slice(2);
try {
  if (!["list", "status", "refunds", "accounting"].includes(command)) throw new Error("Usage: node production.mjs list|status <order-id>|refunds|accounting");
  if (command === "status" && !orderId) throw new Error("A public order ID is required.");
  const client = createProductionMerchantClient({
    apiOrigin: process.env.AJOLPESO_API_ORIGIN,
    apiKey: process.env.AJOLPESO_MERCHANT_API_KEY,
  });
  const result = command === "accounting" ? await client.accountingReport() : command === "refunds" ? await client.listRefunds() :
    await client.listOrders(command === "status" ? { query: orderId } : { limit: 100 });
  // The list endpoint does not return the buyer's capability token.
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
