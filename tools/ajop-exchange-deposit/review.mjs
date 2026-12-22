import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const AJOP = "0x0b4240bf0fbb03e5860a0ca5f9305f72a8a4395b";
export const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x" + "0".repeat(40);
const lower = x => typeof x === "string" ? x.toLowerCase() : "";
const hash = x => /^0x[0-9a-f]{64}$/i.test(x ?? "");
const address = x => /^0x[0-9a-f]{40}$/i.test(x ?? "") && lower(x) !== ZERO;
const decimal = x => typeof x === "string" && /^(0|[1-9][0-9]{0,77})$/.test(x);
function quantity(x) {
  if (typeof x !== "string" || !/^0x[0-9a-f]+$/i.test(x)) throw Error("invalid_rpc_quantity");
  return BigInt(x);
}
function topicAddress(x) {
  if (typeof x !== "string" || !/^0x0{24}[0-9a-f]{40}$/i.test(x)) throw Error("invalid_address_topic");
  return "0x" + x.slice(-40).toLowerCase();
}
function validateClaim(c) {
  if (!c || c.chainId !== 8453 || lower(c.token) !== AJOP || !hash(c.transactionHash) ||
      !address(c.recipient) || !decimal(c.logIndex) || !decimal(c.amountAtomic) ||
      BigInt(c.amountAtomic) === 0n || BigInt(c.amountAtomic) >= 2n ** 256n ||
      (c.sender !== undefined && !address(c.sender))) throw Error("invalid_deposit_claim");
}

// Read-only evidence. A caller must authenticate the receiving address and
// persist a unique (chainId, transactionHash, logIndex) before crediting.
export async function reviewAjopDeposit(claim, urls, fetchImpl = fetch) {
  validateClaim(claim);
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(url => {
    try { const u = new URL(url); return u.protocol !== "https:" || !!(u.username || u.password || u.hash); }
    catch { return true; }
  }) || new Set(urls.map(url => new URL(url).origin)).size !== 2) throw Error("two_https_origins_required");

  async function inspect(url) {
    async function rpc(method, params) {
      if (!["eth_chainId", "eth_getTransactionReceipt", "eth_getBlockByNumber"].includes(method)) throw Error("method_denied");
      try {
        const response = await fetchImpl(url, { method: "POST", redirect: "error", cache: "no-store",
          signal: AbortSignal.timeout(15000), headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
        const result = await response.json();
        if (!response.ok || result.id !== 1 || result.error || !Object.hasOwn(result, "result")) throw Error();
        return result.result;
      } catch { throw Error("rpc_unavailable_" + method); }
    }
    const [chain, receipt, finalized] = await Promise.all([
      rpc("eth_chainId", []),
      rpc("eth_getTransactionReceipt", [lower(claim.transactionHash)]),
      rpc("eth_getBlockByNumber", ["finalized", false])
    ]);
    if (quantity(chain) !== 8453n) throw Error("wrong_chain");
    if (!receipt || !finalized) throw Error("receipt_or_finality_unavailable");
    if (lower(receipt.transactionHash) !== lower(claim.transactionHash) || receipt.status !== "0x1" ||
        !hash(receipt.blockHash) || !hash(finalized.hash) || !Array.isArray(receipt.logs)) throw Error("invalid_receipt");
    const block = quantity(receipt.blockNumber), finalBlock = quantity(finalized.number);
    if (finalBlock < block) throw Error("not_finalized");
    const canonical = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
    if (!canonical || quantity(canonical.number) !== block || lower(canonical.hash) !== lower(receipt.blockHash) ||
        (finalBlock === block && lower(finalized.hash) !== lower(canonical.hash))) throw Error("noncanonical_receipt");

    const matchingIndex = receipt.logs.filter(log => quantity(log.logIndex) === BigInt(claim.logIndex));
    if (matchingIndex.length !== 1) throw Error("log_index_missing_or_duplicate");
    const log = matchingIndex[0];
    if (log.removed || lower(log.address) !== AJOP || lower(log.transactionHash) !== lower(claim.transactionHash) ||
        lower(log.blockHash) !== lower(receipt.blockHash) || quantity(log.blockNumber) !== block ||
        !Array.isArray(log.topics) || log.topics.length !== 3 || lower(log.topics[0]) !== TRANSFER ||
        !hash(log.data)) throw Error("not_ajop_transfer");
    const sender = topicAddress(log.topics[1]), recipient = topicAddress(log.topics[2]);
    if (sender === ZERO) throw Error("mint_is_not_deposit");
    if (recipient !== lower(claim.recipient) || sender === recipient ||
        (claim.sender !== undefined && sender !== lower(claim.sender)) ||
        quantity(log.data) !== BigInt(claim.amountAtomic)) throw Error("transfer_mismatch");
    return { block: block.toString(), blockHash: lower(receipt.blockHash), sender, recipient,
      amountAtomic: quantity(log.data).toString(), finalizedBlock: finalBlock.toString() };
  }
  const [a, b] = await Promise.all(urls.map(inspect));
  for (const key of ["block", "blockHash", "sender", "recipient", "amountAtomic"]) {
    if (a[key] !== b[key]) throw Error("rpc_disagreement");
  }
  return { observedAt: new Date().toISOString(), chainId: 8453, token: AJOP, decimals: 18,
    transactionHash: lower(claim.transactionHash), logIndex: claim.logIndex, ...a,
    providers: urls.map((url, i) => ({ origin: new URL(url).origin, finalizedBlock: [a, b][i].finalizedBlock })),
    classification: "CHAIN_TRANSFER_VERIFIED", creditApplied: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const claim = JSON.parse((await readFile(process.argv[2], "utf8")).replace(/^\uFEFF/, ""));
    const urls = [process.env.AJOP_RPC_PRIMARY || "https://base.gateway.tenderly.co",
      process.env.AJOP_RPC_SECONDARY || "https://mainnet.base.org"];
    console.log(JSON.stringify(await reviewAjopDeposit(claim, urls), null, 2));
  } catch (error) {
    console.error(String(error.message));
    process.exitCode = 1;
  }
}
