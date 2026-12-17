import { pathToFileURL } from "node:url";
import { estimateBasePilotFees } from "./base-pilot-fees.mjs";

export const RECIPIENT = "0x556cA364EA9512fca9E501349630EfF15f16B9a9";
export const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const AMOUNT = 10000n;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const QUANTITY = /^0x[0-9a-f]+$/i;
const ALLOWED = new Set(["eth_chainId", "eth_getBlockByNumber", "eth_getBalance", "eth_call", "eth_estimateGas", "eth_gasPrice", "eth_getTransactionCount"]);
const word = value => value.slice(2).toLowerCase().padStart(64, "0");
const hex = value => "0x" + value.toString(16);

// Read-only simulation. The wallet remains responsible for the final fee quote.
export async function preflightPilot(payer, urls, fetchImpl = fetch) {
  if (!ADDRESS.test(payer) || /^0x0{40}$/i.test(payer) || payer.toLowerCase() === RECIPIENT.toLowerCase()) {
    throw Error("A distinct, nonzero public payer address is required.");
  }
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(u => new URL(u).protocol !== "https:") ||
      new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("Two distinct HTTPS RPC providers are required.");
  async function rpc(url, method, params) {
    if (!ALLOWED.has(method)) throw Error("Method not allowed.");
    try {
      const response = await fetchImpl(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const body = await response.json();
      if (!response.ok || body.id !== 1 || body.error || !Object.hasOwn(body, "result")) throw Error();
      return body.result;
    } catch { throw Error(`RPC ${method} unavailable.`); }
  }
  const quantity = value => { if (typeof value !== "string" || !QUANTITY.test(value)) throw Error("Invalid RPC quantity."); return BigInt(value); };
  const heads = await Promise.all(urls.map(async url => {
    if (quantity(await rpc(url, "eth_chainId", [])) !== 8453n) throw Error("RPC is not Base mainnet.");
    const block = await rpc(url, "eth_getBlockByNumber", ["finalized", false]);
    return quantity(block?.number);
  }));
  const block = hex(heads[0] < heads[1] ? heads[0] : heads[1]);
  const data = "0xa9059cbb" + word(RECIPIENT) + word(hex(AMOUNT));
  const results = await Promise.all(urls.map(async url => {
    const header = await rpc(url, "eth_getBlockByNumber", [block, false]);
    if (!header || !/^0x[0-9a-f]{64}$/i.test(header.hash || "")) throw Error("Finalized block unavailable.");
    const [eth, usdc] = await Promise.all([
      rpc(url, "eth_getBalance", [payer, block]),
      rpc(url, "eth_call", [{ to: USDC, data: "0x70a08231" + word(payer) }, block]),
    ]);
    let simulation = false, gas = null, gasPrice = null, feeEstimate = null;
    try {
      const tx = { from: payer, to: USDC, data, value: "0x0" };
      const returned = await rpc(url, "eth_call", [tx, block]);
      if (!/^0x0*1$/i.test(returned || "")) throw Error();
      gas = quantity(await rpc(url, "eth_estimateGas", [tx, block]));
      gasPrice = quantity(await rpc(url, "eth_gasPrice", []));
      simulation = true;
      feeEstimate = await estimateBasePilotFees({ rpc: (method, params) => rpc(url, method, params),
        block, header, payer, token: USDC, data, gas, gasPrice });
    } catch { /* A failed simulation cannot authorize a payment. */ }
    return { hash: header.hash.toLowerCase(), eth: quantity(eth), usdc: quantity(usdc), simulation, gas, gasPrice, feeEstimate };
  }));
  const [a, b] = results;
  const agreement = a.hash === b.hash && a.eth === b.eth && a.usdc === b.usdc;
  const fees = results.map(r => r.gas !== null && r.gasPrice !== null ? r.gas * r.gasPrice : null);
  const readyForWalletReview = agreement && a.usdc >= AMOUNT && a.eth > 0n &&
    results.every(r => r.simulation && r.feeEstimate !== null && a.eth >= r.feeEstimate.estimatedTotal) &&
    a.feeEstimate.nonce === b.feeEstimate.nonce;
  return { chainId: 8453, payer, recipient: RECIPIENT, token: USDC, amountAtomic: AMOUNT.toString(),
    finalizedBlock: BigInt(block).toString(), agreement, ethWei: a.eth.toString(), usdcAtomic: a.usdc.toString(),
    simulations: results.map(r => r.simulation), executionFeeWei: fees.map(f => f?.toString() ?? null),
    feeEstimates: results.map(r => r.feeEstimate ? Object.fromEntries(Object.entries(r.feeEstimate).map(([k,v]) => [k, v.toString()])) : null),
    readyForWalletReview, totalFeeVerified: false, note: "Estimated execution ceiling plus current L1 and operator fees. Recheck pending nonce, fees and limits in the wallet; these estimates can change. No transaction was sent." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org", process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
  try { console.log(JSON.stringify(await preflightPilot(process.argv[2] || "", urls), null, 2)); }
  catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
}
