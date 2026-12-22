import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { RECIPIENT, scanIncoming } from "./scan-base-usdc-incoming.mjs";

const TOKEN = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x[0-9a-f]+$/i;
const hex = n => "0x" + n.toString(16);

// A checkpoint is usable only when both providers agreed on a finalized anchor.
export async function prepareNextScan({ checkpoint, urls, windowSize = 100, fetchImpl = fetch }) {
  if (checkpoint?.agreed !== true || checkpoint.chainId !== 8453 ||
      checkpoint.recipient?.toLowerCase() !== RECIPIENT.toLowerCase() ||
      checkpoint.token?.toLowerCase() !== TOKEN.toLowerCase() ||
      !/^\d+$/.test(checkpoint.toBlock ?? "") || !Array.isArray(checkpoint.providers) ||
      checkpoint.providers.length !== 2 || !checkpoint.providers.every(p => p.complete && HASH.test(p.anchorHash ?? "")) ||
      checkpoint.providers[0].anchorHash.toLowerCase() !== checkpoint.providers[1].anchorHash.toLowerCase() ||
      !Array.isArray(urls) || urls.length !== 2 ||
      urls.some(url => new URL(url).protocol !== "https:") ||
      new Set(urls.map(url => new URL(url).origin)).size !== 2 ||
      !Number.isInteger(windowSize) || windowSize < 1 || windowSize > 1000) {
    throw new Error("Invalid checkpoint or providers.");
  }
  const last = BigInt(checkpoint.toBlock);
  async function rpc(url, method, params) {
    try {
      const response = await fetchImpl(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        redirect: "error", signal: AbortSignal.timeout(12000),
      });
      const body = await response.json();
      if (!response.ok || body.id !== 1 || body.error || !Object.hasOwn(body, "result")) throw Error();
      return body.result;
    } catch { throw new Error("RPC unavailable."); }
  }
  const heights = await Promise.all(urls.map(async url => {
    const chain = await rpc(url, "eth_chainId", []);
    const anchor = await rpc(url, "eth_getBlockByNumber", [hex(last), false]);
    const finalized = await rpc(url, "eth_getBlockByNumber", ["finalized", false]);
    if (chain !== "0x2105" || !QUANTITY.test(anchor?.number ?? "") || BigInt(anchor.number) !== last ||
        anchor.hash?.toLowerCase() !== checkpoint.providers[0].anchorHash.toLowerCase() ||
        !QUANTITY.test(finalized?.number ?? "") || BigInt(finalized.number) < last) {
      throw new Error("Checkpoint anchor is not confirmed on Base.");
    }
    return BigInt(finalized.number);
  }));
  const end = heights[0] < heights[1] ? heights[0] : heights[1];
  if (end === last) return null;
  const to = end < last + 20000n ? end : last + 20000n;
  return scanIncoming({ urls, from: last + 1n, to, windowSize, fetchImpl });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [previous, output, window] = process.argv.slice(2);
    if (!previous || !output || process.argv.length > 5) throw Error();
    const checkpoint = JSON.parse(await readFile(previous, "utf8"));
    const result = await prepareNextScan({
      checkpoint, urls: [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL],
      windowSize: window === undefined ? 100 : Number(window),
    });
    if (!result) console.log("No new finalized blocks.");
    else {
      await writeFile(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
      console.log(JSON.stringify({ from: result.fromBlock, to: result.toBlock, agreed: result.agreed }));
      if (!result.agreed) process.exitCode = 1;
    }
  } catch {
    console.error("Checkpoint scan failed. Check input, providers, and output path.");
    process.exitCode = 1;
  }
}
