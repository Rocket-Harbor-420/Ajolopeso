import { pathToFileURL } from "node:url";

const origin = "https://ajolopeso-proyecto.sunsetgull22.chatgpt.site";

// Update these expectations only alongside an authorized change of service mode.
export const expectations = {
  "/api/v1/health": {
    status: "ok",
    service: "ajolopeso-public-api",
    merchantApi: "testnet-only",
    productionPayments: "not-available",
    tokenContract: "issuance-unverified",
  },
  "/api/v1/project": {
    name: "Ajolopeso",
    merchantCheckout: "testnet-only; no production checkout",
    tokenContract: "issuance-unverified",
    productionDeployment: {
      chainId: 8453,
      coordinator: "0x163665C04D4355dB1424d480e19417a0Ac97f2AB",
      creationTransaction: "0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf",
    },
    proposedLaunch: { chainId: 8453, contractAddress: null },
  },
};

function matchesExpected(actual, expected) {
  if (expected === null || typeof expected !== "object") return actual === expected;
  if (!actual || typeof actual !== "object" || Array.isArray(actual)) return false;
  return Object.entries(expected).every(([key, value]) => matchesExpected(actual[key], value));
}

export async function checkPublicService(fetchImpl = fetch) {
  const results = [];
  for (const [path, fields] of Object.entries(expectations)) {
    const result = { path, ok: false, issues: [] };
    try {
      const response = await fetchImpl(origin + path, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { accept: "application/json" },
      });
      result.httpStatus = response.status;
      if (!response.ok) throw new Error("http-status");
      const body = await response.text();
      if (body.length > 65536) throw new Error("response-too-large");
      const data = JSON.parse(body);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("invalid-object");
      for (const [field, expected] of Object.entries(fields)) {
        if (!matchesExpected(data[field], expected)) result.issues.push(`Unexpected or missing ${field}`);
      }
      result.ok = result.issues.length === 0;
    } catch (error) {
      result.issues.push(error instanceof SyntaxError ? "invalid-json" : "request-or-response-failed");
    }
    results.push(result);
  }
  return { checkedAt: new Date().toISOString(), origin, ok: results.every(result => result.ok), results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await checkPublicService();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}
