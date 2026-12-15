import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const ID = /^[a-f0-9]{32}$/i;

export function validateHyperdriveConfiguration(config) {
  const bindings = config?.hyperdrive?.filter((entry) => entry.binding === "HYPERDRIVE") ?? [];
  if (bindings.length !== 1 || !ID.test(bindings[0].id ?? "")) {
    throw new Error("A single concrete HYPERDRIVE binding ID is required.");
  }
  return bindings[0].id;
}

export async function verifyHyperdriveFresh({ config, accountId, apiToken, fetchImpl = fetch }) {
  const id = validateHyperdriveConfiguration(config);
  if (!ID.test(accountId ?? "") || !apiToken) throw new Error("Cloudflare account ID and read-only API token are required.");
  const response = await fetchImpl(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/hyperdrive/configs/${id}`,
    { headers: { Authorization: `Bearer ${apiToken}` }, signal: AbortSignal.timeout(15000) },
  );
  if (!response.ok) throw new Error("Cloudflare Hyperdrive configuration could not be read.");
  const body = await response.json();
  if (body.success !== true || body.result?.id !== id || body.result?.caching?.disabled !== true) {
    throw new Error("The bound Hyperdrive configuration does not confirm disabled query caching.");
  }
  return { id, cachingDisabled: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const configPath = process.argv[2];
    if (!configPath) throw new Error("Pass a strict JSON Wrangler configuration path.");
    const config = JSON.parse(await readFile(configPath, "utf8"));
    const result = await verifyHyperdriveFresh({
      config,
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
      apiToken: process.env.CLOUDFLARE_API_TOKEN,
    });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
