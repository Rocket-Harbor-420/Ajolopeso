import { verifyMessage } from "./verify-message-bundle.js";
import { paymentAuthorizationMessage } from "./payment-authorization.js";

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const INVOICE_PAID = "0x787fcac3b50ab9534e1ef2e289dfa2a75eb9481de9f9061d4773232074751582";
const address = v => typeof v === "string" && /^0x[0-9a-f]{40}$/i.test(v) && !/^0x0{40}$/i.test(v);
const hash = v => typeof v === "string" && /^0x[0-9a-f]{64}$/i.test(v);
const lower = v => typeof v === "string" ? v.toLowerCase() : "";
const word = v => BigInt(v).toString(16).padStart(64, "0");
const addressWord = v => lower(v).slice(2).padStart(64, "0");
const quantity = v => {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw Error("invalid_router_rpc_quantity");
  return BigInt(v);
};
const asAddress = v => {
  if (!hash(v) || !/^0x0{24}/i.test(v)) throw Error("invalid_router_abi_address");
  return "0x" + v.slice(-40).toLowerCase();
};
async function codeHash(code) {
  if (typeof code !== "string" || !/^0x(?:[0-9a-f]{2})+$/i.test(code)) throw Error("invalid_router_code");
  const bytes = Uint8Array.from(code.slice(2).match(/../g), x => parseInt(x, 16));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), x => x.toString(16).padStart(2, "0")).join("");
}
function context(order, config) {
  if (!order || Number(order.chainId) !== 8453 || lower(order.tokenAddress) !== USDC || !hash(order.orderHash) ||
      !address(order.expectedPayer) || !address(order.recipient) || lower(order.expectedPayer) === lower(order.recipient) ||
      !address(config?.address) || !/^[0-9a-f]{64}$/i.test(config?.runtimeSha256 || "") ||
      lower(config.treasury) !== lower(order.recipient) ||
      typeof order.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(order.amountAtomic)) throw Error("invalid_router_configuration");
  const amount = BigInt(order.amountAtomic), expiry = Math.floor(Date.parse(order.expiresAt) / 1000);
  if (amount > 1000000000000n || !Number.isSafeInteger(expiry) || expiry <= 0) throw Error("invalid_router_order");
  return { amount, expiry };
}
function validateUrls(urls) {
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(u => new URL(u).protocol !== "https:") ||
      new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("invalid_router_rpc_configuration");
}
async function rpc(url, method, params, fetchImpl) {
  try {
    const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), redirect: "error", signal: AbortSignal.timeout(6000) });
    const body = await response.json();
    if (!response.ok || body.id !== 1 || body.error || !Object.hasOwn(body, "result")) throw Error();
    return body.result;
  } catch { throw Error("router_rpc_unavailable"); }
}

// Calldata only. The merchant and payer each review and submit their own transactions.
export function routerCalls(order, config) {
  const { amount, expiry } = context(order, config);
  const id = lower(order.orderHash).slice(2);
  return { create: { to: config.address, data: "0x145f0710" + id + addressWord(order.expectedPayer) + word(amount) + word(expiry) },
    approveExact: { to: USDC, data: "0x095ea7b3" + addressWord(config.address) + word(amount) },
    pay: { to: config.address, data: "0x222ab347" + id } };
}

export async function inspectRouterInvoice({ order, config, urls, fetchImpl = fetch }) {
  const { amount, expiry } = context(order, config);
  validateUrls(urls);
  const heads = await Promise.all(urls.map(async url => {
    const [chain, finalized] = await Promise.all([rpc(url, "eth_chainId", [], fetchImpl), rpc(url, "eth_getBlockByNumber", ["finalized", false], fetchImpl)]);
    if (quantity(chain) !== 8453n || !hash(finalized?.hash)) throw Error("router_chain_mismatch");
    return quantity(finalized.number);
  }));
  const height = heads[0] < heads[1] ? heads[0] : heads[1], block = "0x" + height.toString(16);
  const checks = await Promise.all(urls.map(async url => {
    const call = data => rpc(url, "eth_call", [{ to: config.address, data }, block], fetchImpl);
    const [canonical, code, treasury, paused, invoice] = await Promise.all([
      rpc(url, "eth_getBlockByNumber", [block, false], fetchImpl), rpc(url, "eth_getCode", [config.address, block], fetchImpl),
      call("0x61d027b3"), call("0x5c975abb"), call("0xf8a8a076" + lower(order.orderHash).slice(2))]);
    if (!hash(canonical?.hash) || quantity(canonical.number) !== height || await codeHash(code) !== lower(config.runtimeSha256) ||
        asAddress(treasury) !== lower(order.recipient) || !hash(paused) || !/^0x[0-9a-f]{256}$/i.test(invoice || "")) throw Error("router_state_mismatch");
    const words = invoice.slice(2).match(/.{64}/g), status = BigInt("0x" + words[3]);
    const matches = asAddress("0x" + words[0]) === lower(order.expectedPayer) && BigInt("0x" + words[1]) === amount && BigInt("0x" + words[2]) === BigInt(expiry);
    const state = status === 0n ? "awaiting_registration" : !matches ? "invoice_mismatch" : status === 2n ? "paid" : status === 3n ? "cancelled" : status !== 1n ? "invoice_mismatch" : quantity(paused) !== 0n ? "paused" : "ready";
    return { hash: lower(canonical.hash), state };
  }));
  if (checks[0].hash !== checks[1].hash || checks[0].state !== checks[1].state) throw Error("router_rpc_disagreement");
  return { state: checks[0].state, finalizedBlock: height.toString() };
}

export async function verifyRouterPayment({ order, config, urls, transactionHash, payerAuthorization, claimTxHash, fetchImpl = fetch, minConfirmations = 2 }) {
  let authorized = false;
  try { authorized = await verifyMessage({ address: order.expectedPayer, message: paymentAuthorizationMessage(order, transactionHash), signature: payerAuthorization }); } catch {}
  if (!authorized) throw Error("invalid_router_authorization");
  return verifyRouterSettlement({ order, config, urls, transactionHash, claimTxHash, fetchImpl, minConfirmations });
}

// Internal reconciliation for indexed router events. The verified transaction itself
// must be signed by the bound payer and call payInvoice with this exact order hash.
// Never expose this function directly as a public payment submission endpoint.
export async function verifyRouterSettlement({ order, config, urls, transactionHash, claimTxHash, fetchImpl = fetch, minConfirmations = 2 }) {
  const { amount, expiry } = context(order, config);
  validateUrls(urls);
  if (!hash(transactionHash) || typeof claimTxHash !== "function" || !Number.isInteger(minConfirmations) || minConfirmations < 2) throw Error("invalid_router_verification");
  const calls = routerCalls(order, config);
  const checks = await Promise.all(urls.map(async url => {
    const [chain, tx, receipt, head, finalized] = await Promise.all([
      rpc(url, "eth_chainId", [], fetchImpl), rpc(url, "eth_getTransactionByHash", [transactionHash], fetchImpl),
      rpc(url, "eth_getTransactionReceipt", [transactionHash], fetchImpl), rpc(url, "eth_getBlockByNumber", ["latest", false], fetchImpl),
      rpc(url, "eth_getBlockByNumber", ["finalized", false], fetchImpl)]);
    if (quantity(chain) !== 8453n || !tx || !receipt || lower(tx.hash) !== lower(transactionHash) || lower(receipt.transactionHash) !== lower(transactionHash) ||
        lower(tx.from) !== lower(order.expectedPayer) || lower(tx.to) !== lower(config.address) || lower(tx.input) !== lower(calls.pay.data) ||
        quantity(tx.value) !== 0n || receipt.status !== "0x1" || !hash(receipt.blockHash) || lower(tx.blockHash) !== lower(receipt.blockHash)) throw Error("router_transaction_mismatch");
    const block = receipt.blockNumber, height = quantity(block);
    const [canonical, code, treasury] = await Promise.all([rpc(url, "eth_getBlockByNumber", [block, false], fetchImpl),
      rpc(url, "eth_getCode", [config.address, block], fetchImpl), rpc(url, "eth_call", [{ to: config.address, data: "0x61d027b3" }, block], fetchImpl)]);
    const created = Date.parse(order.createdAt), time = quantity(canonical?.timestamp) * 1000n;
    if (!hash(canonical?.hash) || lower(canonical.hash) !== lower(receipt.blockHash) || quantity(canonical.number) !== height ||
        await codeHash(code) !== lower(config.runtimeSha256) || asAddress(treasury) !== lower(order.recipient) ||
        !Number.isFinite(created) || time < BigInt(Math.floor(created / 1000) * 1000) || time >= BigInt(expiry) * 1000n) throw Error("router_evidence_mismatch");
    let paid = 0, transferred = 0;
    for (const log of receipt.logs || []) {
      const topics = (log.topics || []).map(lower);
      if (lower(log.address) === lower(config.address) && topics.length === 4 && topics[0] === INVOICE_PAID &&
          topics[1] === lower(order.orderHash) && asAddress(topics[2]) === lower(order.expectedPayer) && asAddress(topics[3]) === USDC && hash(log.data) && BigInt(log.data) === amount) paid++;
      if (lower(log.address) === USDC && topics.length === 3 && topics[0] === TRANSFER &&
          asAddress(topics[1]) === lower(order.expectedPayer) && asAddress(topics[2]) === lower(order.recipient) && hash(log.data) && BigInt(log.data) === amount) transferred++;
    }
    if (paid !== 1 || transferred !== 1) throw Error("router_events_mismatch");
    const latest = quantity(head?.number), final = quantity(finalized?.number);
    if (latest < height || final > latest) throw Error("router_head_mismatch");
    return { hash: lower(canonical.hash), height, confirmations: latest - height + 1n, finalized: final >= height };
  }));
  if (checks[0].hash !== checks[1].hash || checks[0].height !== checks[1].height) throw Error("router_rpc_disagreement");
  const confirmations = Number(checks[0].confirmations < checks[1].confirmations ? checks[0].confirmations : checks[1].confirmations);
  if (confirmations < minConfirmations || checks.some(c => !c.finalized)) return { state: "pending", transactionHash, confirmations, requiredConfirmations: minConfirmations, finalityStatus: "awaiting_finality" };
  if (await claimTxHash({ transactionHash: lower(transactionHash), orderId: order.id, blockNumber: checks[0].height.toString(), payer: order.expectedPayer }) !== true) {
    const error = Error("transaction_already_claimed"); error.code = "transaction_already_claimed"; throw error;
  }
  return { state: "confirmed", transactionHash, blockNumber: checks[0].height.toString(), confirmations, finalityStatus: "finalized" };
}
