import { BASE_USDC_ADDRESS, encodeErc20Transfer, ensureBaseMainnet, ensureExactEvmChain, estimateBaseMainnetNativeFee, estimateEvmNativeFee, formatNativeEthFee, formatTokenAmount } from "./checkout-helpers.js";
import { applyCheckoutLanguage, checkoutMessage, chooseCheckoutLanguage } from "./checkout-i18n.js";
import qrcode from "../../../sdk/vendor/qrcode-generator.mjs";

const apiBaseUrl = String(window.AJOLOPESO_CHECKOUT_CONFIG?.apiBaseUrl || "").replace(/\/$/, "");
let language = chooseCheckoutLanguage(location.search, navigator.language);
const statusEl = document.querySelector("#status");
const payButton = document.querySelector("#pay");
const checkButton = document.querySelector("#check-tx");
const txInput = document.querySelector("#tx-hash");
let order = null;
let orderId = null;
let customerToken = null;
let verificationInFlight = false;
const SUPPORTED_TESTNETS = new Map([
  [97, "BNB Smart Chain Testnet"],
  [1952, "X Layer Testnet"],
  [80002, "Polygon Amoy"],
  [421614, "Arbitrum Sepolia"],
  [84532, "Base Sepolia"],
  [11155111, "Ethereum Sepolia"],
  [5042002, "Arc Testnet"],
]);

function t(key, values = {}) { return checkoutMessage(language, key, values); }

function setStatus(message, kind = "info") {
  statusEl.textContent = message;
  statusEl.dataset.kind = kind;
}

function text(selector, value) {
  document.querySelector(selector).textContent = value;
}

function getOrderAccess() {
  const values = new URLSearchParams(location.hash.slice(1));
  return { id: values.get("orderId"), token: values.get("token") };
}

async function api(path, init = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${customerToken}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || t("api.failed"));
  return body;
}

async function loadOrder() {
  const next = await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
  order = next;
  const production = Number(next.chainId) === 8453 && next.environment === "production";
  if (production) {
    if (next.tokenAddress?.toLowerCase() !== BASE_USDC_ADDRESS.toLowerCase() || next.tokenSymbol !== "USDC" || Number(next.tokenDecimals) !== 6) {
      throw new Error(t("invalid.production"));
    }
  } else if (next.environment !== "testnet" || !SUPPORTED_TESTNETS.has(Number(next.chainId))
    || !/^0x[0-9a-fA-F]{40}$/.test(next.tokenAddress || "")
    || typeof next.tokenSymbol !== "string" || !/^[A-Za-z0-9._-]{1,12}$/.test(next.tokenSymbol)
    || !Number.isInteger(next.tokenDecimals) || next.tokenDecimals < 0 || next.tokenDecimals > 36) {
    throw new Error(t("invalid.testnet"));
  }
  text("#title", production ? t("title") : t("testnet.title", { symbol: next.tokenSymbol }));
  text("#amount", `${formatTokenAmount(next.amountAtomic, Number(next.tokenDecimals))} ${next.tokenSymbol}${production ? "" : " · TESTNET"}`);
  text("#network", production ? "Base mainnet" : `${SUPPORTED_TESTNETS.get(Number(next.chainId))} · TESTNET`);
  document.querySelector("#environment-warning").hidden = production;
  text("#recipient", next.recipient);
  if (next.submittedTransactionHash) txInput.value = next.submittedTransactionHash;
  text("#fee-estimate", t("fee.initial"));
  text("#expires", new Date(next.expiresAt).toLocaleString(language === "es" ? "es-MX" : "en-US"));
  const checkoutUrl = new URL(location.href);
  checkoutUrl.hash = new URLSearchParams({ orderId, token: customerToken }).toString();
  const qr = qrcode(0, "M");
  qr.addData(checkoutUrl.toString());
  qr.make();
  document.querySelector("#checkout-qr").src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.createSvgTag(4, 12, t("qr.title")))}`;
  document.querySelector("#share-payment").hidden = Boolean(next.paymentsPaused);
  document.querySelector("#copy-recipient").disabled = Boolean(next.paymentsPaused);
  checkButton.disabled = false;
  const terminal = ["confirmed", "expired", "cancelled"].includes(next.status);
  payButton.disabled = Boolean(next.paymentsPaused) || terminal || next.status !== "pending";
  if (next.status === "confirmed") {
    setStatus(t("status.confirmed"), "success");
    if (production) {
      const link = document.createElement("a");
      link.href = `https://basescan.org/tx/${next.transactionHash}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = t("receipt.link");
      document.querySelector("#receipt").replaceChildren(link);
    } else {
      document.querySelector("#receipt").textContent = `${t("receipt.testnet")}: ${next.transactionHash}`;
    }
  } else if (next.status === "expired") setStatus(t("status.expired"), "error");
  else if (next.status === "cancelled") setStatus(t("status.cancelled"), "error");
  else if (next.paymentsPaused) setStatus(next.submittedTransactionHash ? t("status.paused.submitted") : t("status.paused"), "error");
  else setStatus(next.submittedTransactionHash ? t("status.ready.submitted") : t("status.ready"));
}

async function pay() {
  if (!window.ethereum) throw new Error(t("wallet.missing"));
  if (order.environment === "production") await ensureBaseMainnet(window.ethereum);
  else await ensureExactEvmChain(window.ethereum, Number(order.chainId));
  const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
  const payer = accounts?.[0];
  if (!payer) throw new Error(t("wallet.no.account"));
  if (order.expectedPayer && payer.toLowerCase() !== order.expectedPayer.toLowerCase()) throw new Error(t("wallet.wrong.payer"));
  const data = encodeErc20Transfer(order.recipient, order.amountAtomic);
  const transaction = { from: payer, to: order.tokenAddress, value: "0x0", data };
  setStatus(t("fee.calculating"));
  try {
    if (order.environment === "production") {
      const feeEstimate = await estimateBaseMainnetNativeFee(window.ethereum, transaction);
      text("#fee-estimate", `≈ ${formatNativeEthFee(feeEstimate.total)} ETH · ${t("fee.includes.base.l1")}`);
    } else {
      const estimatedFeeWei = await estimateEvmNativeFee(window.ethereum, transaction);
      text("#fee-estimate", `≈ ${formatTokenAmount(estimatedFeeWei, 18)} ${t("testnet.nativeGas")}`);
    }
    setStatus(t("fee.review"));
  } catch {
    text("#fee-estimate", t("fee.unavailable"));
    setStatus(t("fee.unavailable.status"), "error");
  }
  const hash = await window.ethereum.request({ method: "eth_sendTransaction", params: [transaction] });
  txInput.value = hash;
  await submitTransaction(hash);
}

async function submitTransaction(hash) {
  if (verificationInFlight) return;
  verificationInFlight = true;
  try {
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error(t("tx.invalid"));
  setStatus(t("tx.verifying"));
  const result = await api(`/v1/public/orders/${encodeURIComponent(orderId)}/transactions`, {
    method: "POST",
    body: JSON.stringify({ transactionHash: hash }),
  });
  await loadOrder();
  if (result.state === "confirmed") {
    setStatus(t(order.environment === "testnet" ? "tx.confirmed.testnet" : "tx.confirmed"), "success");
  } else if (result.finalityStatus === "awaiting_finality") {
    setStatus(t("tx.awaiting.finality", { confirmations: result.confirmations ?? 0, required: result.requiredConfirmations ?? "—" }), "info");
  } else if (result.finalityStatus === "canonicality_pending") {
    setStatus(t("tx.canonicality.pending"), "info");
  } else if (result.finalityStatus === "rpc_disagreement") {
    setStatus(t("tx.rpc.disagreement"), "info");
  } else if (result.finalityStatus === "confirmations_pending") {
    setStatus(t("tx.pending", { confirmations: result.confirmations ?? 0, required: result.requiredConfirmations ?? "—" }), "info");
  } else {
    setStatus(t("tx.pending", { confirmations: result.confirmations ?? 0, required: result.requiredConfirmations ?? "—" }), "info");
  }
  } finally {
    verificationInFlight = false;
  }
}

payButton.addEventListener("click", async () => {
  payButton.disabled = true;
  try { await pay(); } catch (error) { setStatus(error.message || t("wallet.failed"), "error"); }
  finally { if (order?.status === "pending") payButton.disabled = false; }
});

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  try { await submitTransaction(txInput.value.trim()); } catch (error) { setStatus(error.message || t("verify.failed"), "error"); }
  finally { checkButton.disabled = false; }
});

document.querySelector("#copy-recipient").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(order.recipient); setStatus(t("copy.success")); }
  catch { setStatus(t("copy.failed"), "error"); }
});

document.querySelector("#copy-link").addEventListener("click", async () => {
  const link = new URL(location.href);
  link.hash = new URLSearchParams({ orderId, token: customerToken }).toString();
  try { await navigator.clipboard.writeText(link.toString()); setStatus(t("link.success")); }
  catch { setStatus(t("link.failed"), "error"); }
});

document.querySelector("#language-toggle").addEventListener("click", async () => {
  language = language === "es" ? "en" : "es";
  applyCheckoutLanguage(language);
  if (order) {
    try { await loadOrder(); }
    catch (error) { setStatus(error.message || t("load.failed"), "error"); }
  }
});

async function start() {
  applyCheckoutLanguage(language);
  const access = getOrderAccess();
  orderId = access.id;
  customerToken = access.token;
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  if (!apiBaseUrl || !/^https:\/\//i.test(apiBaseUrl)) throw new Error(t("api.https"));
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId) || !customerToken || !/^[A-Za-z0-9_-]{32,128}$/.test(customerToken)) {
    throw new Error(t("order.invalid"));
  }
  await loadOrder();
  const verifySubmittedPayment = () => {
    if (document.visibilityState === "hidden" || order?.status !== "pending") return;
    const submittedHash = order.submittedTransactionHash;
    if (submittedHash) {
      txInput.value = submittedHash;
      submitTransaction(submittedHash).catch(() => setStatus(t("verify.retry"), "info"));
    } else {
      loadOrder().catch(() => {});
    }
  };
  window.setInterval(verifySubmittedPayment, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") verifySubmittedPayment();
  });
}

start().catch((error) => setStatus(error.message || t("load.failed"), "error"));
