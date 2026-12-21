import { pathToFileURL } from "node:url";
import { createProductionMerchantClient } from "../../../sdk/merchant-production.js";

const flags = { "--payment-state": "paymentState", "--status": "status", "--from": "from",
  "--to": "to", "--query": "query", "--limit": "limit", "--offset": "offset" };

export async function runProductionCli(args, { env = process.env, fetchImpl = globalThis.fetch, write = console.log } = {}) {
  const [command, ...rest] = args;
  if (!["list", "export", "status", "refunds", "accounting"].includes(command)) {
    throw new Error("Usage: production.mjs list|export [--payment-state STATE] [--from UTC] [--to UTC] [--query ID_OR_HASH] [--limit N] [--offset N] | status ORDER_ID | refunds | accounting");
  }
  const options = {};
  if (command === "list" || command === "export") {
    for (let i = 0; i < rest.length; i += 2) {
      const key = flags[rest[i]], value = rest[i + 1];
      if (!key || value == null || Object.hasOwn(options, key) || (command === "export" && key === "offset")) throw new Error("Invalid or duplicate option.");
      if (key === "limit" || key === "offset") {
        if (!/^\d+$/.test(value)) throw new Error("Pagination must use nonnegative integers.");
        options[key] = Number(value);
      } else options[key] = value;
    }
  } else if ((command === "status" && rest.length !== 1) || (command !== "status" && rest.length)) {
    throw new Error("Invalid arguments.");
  }
  const client = createProductionMerchantClient({ apiOrigin: env.AJOLPESO_API_ORIGIN,
    apiKey: env.AJOLPESO_MERCHANT_API_KEY, fetchImpl });
  const result = command === "accounting" ? await client.accountingReport() :
    command === "refunds" ? await client.listRefunds() :
    command === "status" ? await client.listOrders({ query: rest[0] }) :
    command === "export" ? await client.exportOrders(options) : await client.listOrders(options);
  write(JSON.stringify(result, null, 2));
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { await runProductionCli(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
