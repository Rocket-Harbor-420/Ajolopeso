import { routerCheckoutCalls, BASE_USDC_ADDRESS, productionCheckoutNetwork, assertPayableOrder, assertCurrentWallet, encodeErc20Transfer, ensureBaseMainnet, ensureExactEvmChain, estimateBaseMainnetNativeFee, estimateBaseRouterNativeFee, estimateEvmNativeFee, formatNativeEthFee, formatTokenAmount } from "./checkout-helpers.js";
import { applyCheckoutLanguage, checkoutMessage, chooseCheckoutLanguage } from "./checkout-i18n.js";
import { discoverInjectedWallets } from "./wallet-provider-discovery.js";
import qrcode from "../../../sdk/vendor/qrcode-generator.mjs";
import { requestPaymentAuthorization } from "../../../sdk/payment-authorization.js";

const apiBaseUrl = String(window.AJOLOPESO_CHECKOUT_CONFIG?.apiBaseUrl || "").replace(/\/$/, "");
let language = chooseCheckoutLanguage(location.search, navigator.language);
const statusEl = document.querySelector("#status");
const payButton = document.querySelector("#pay");
const checkButton = document.querySelector("#check-tx");
const txInput = document.querySelector("#tx-hash");
const walletPicker = document.querySelector("#wallet-picker");
const walletSelect = document.querySelector("#wallet-select");
const walletDiscoveryStatus = document.querySelector("#wallet-discovery-status");
let order = null;
let orderId = null;
let customerToken = null;
let verificationInFlight = false;
let cachedAuthorization = null;
let walletProviders = [];
function rememberHash(hash) {
  try { sessionStorage.setItem(`ajolopeso-payment:${orderId}`, hash); } catch { /* storage may be unavailable */ }
}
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

function selectedWalletProvider() {
  if (walletProviders.length === 1) return walletProviders[0].provider;
  return walletProviders.find((wallet) => wallet.id === walletSelect.value)?.provider || null;
}

function updateWalletPickerLanguage() {
  walletDiscoveryStatus.textContent = t("wallet.none.detected");
  if (walletProviders.length > 1) walletSelect.options[0].textContent = t("wallet.choose.label");
}

function updatePayButton() {
  if (!order) return;
  const terminal = ["confirmed", "expired", "cancelled"].includes(order.status);
  payButton.disabled = !selectedWalletProvider() || Boolean(order.paymentsPaused || order.submittedTransactionHash
    || (order.paymentMethod === "base-invoice-router" && order.routerState !== "ready")) || terminal
    || order.status !== "pending" || Boolean(txInput.value);
}

async function loadWalletProviders() {
  walletProviders = await discoverInjectedWallets();
  walletPicker.hidden = walletProviders.length < 2;
  walletDiscoveryStatus.hidden = walletProviders.length > 0;
  walletSelect.replaceChildren();
  for (const wallet of walletProviders) {
    const option = document.createElement("option");
    option.value = wallet.id;
    option.textContent = wallet.name;
    walletSelect.append(option);
  }
  if (walletProviders.length > 1) {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = t("wallet.choose.label");
    placeholder.disabled = true;
    placeholder.selected = true;
    walletSelect.prepend(placeholder);
  }
  updateWalletPickerLanguage();
}

function text(selector, value) {
  document.querySelector(selector).textContent = value;
}

function getOrderAccess() {
  const values = new URLSearchParams(location.hash.slice(1));
  return { id: values.get("orderId") || history.state?.ajopCheckout?.id,
    token: values.get("token") || history.state?.ajopCheckout?.token };
}

async function api(path, init = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${customerToken}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || t("api.failed")), { status: response.status });
  return body;
}

async function loadOrder() {
  const next = await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
  order = next;
  const productionNetwork = next.environment === "production" ? productionCheckoutNetwork(next.chainId) : null;
  const production = Boolean(productionNetwork);
  if (production) {
    if (next.tokenAddress?.toLowerCase() !== productionNetwork.token.toLowerCase() || next.tokenSymbol !== "USDC" || Number(next.tokenDecimals) !== 6) {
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
  text("#network", production ? productionNetwork.name : `${SUPPORTED_TESTNETS.get(Number(next.chainId))} · TESTNET`);
  document.querySelector("#environment-warning").hidden = production;
  text("#recipient", next.recipient);
  if (next.submittedTransactionHash) txInput.value = next.submittedTransactionHash;
  else if (production) {
    try {
      const saved = sessionStorage.getItem(`ajolopeso-payment:${orderId}`);
      if (/^0x[0-9a-f]{64}$/i.test(saved || "")) txInput.value = saved;
    } catch { /* storage may be unavailable */ }
  }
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
  updatePayButton();
  if (next.status === "confirmed") {
    setStatus(t("status.confirmed"), "success");
    if (production) {
      const link = document.createElement("a");
      link.href = `${productionNetwork.explorer}/tx/${next.transactionHash}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = t("receipt.link");
      document.querySelector("#receipt").replaceChildren(link);
    } else {
      document.querySelector("#receipt").textContent = `${t("receipt.testnet")}: ${next.transactionHash}`;
    }
  } else if (next.status === "expired") setStatus(t(production ? "authorization.expired" : "status.expired"), "error");
  else if (next.status === "cancelled") setStatus(t("status.cancelled"), "error");
  else if (next.paymentsPaused) setStatus(next.submittedTransactionHash ? t("status.paused.submitted") : t("status.paused"), "error");
  else setStatus(next.submittedTransactionHash ? t("status.ready.submitted") : t("status.ready"));
}

async function pay() {
  const wallet = selectedWalletProvider();
  if (!wallet) throw new Error(t("wallet.missing"));
  if (order.environment === "production" && Number(order.chainId) === 8453) await ensureBaseMainnet(wallet);
  else await ensureExactEvmChain(wallet, Number(order.chainId));
  const accounts = await wallet.request({ method: "eth_requestAccounts" });
  const payer = accounts?.[0];
  if (!payer) throw new Error(t("wallet.no.account"));
  if (order.environment === "production") {
    const code = await wallet.request({ method: "eth_getCode", params: [payer, "latest"] });
    if (code !== "0x") throw new Error(t("wallet.eoa.required"));
  }
  if (order.expectedPayer && payer.toLowerCase() !== order.expectedPayer.toLowerCase()) throw new Error(t("wallet.wrong.payer"));
  if (order.paymentMethod === "base-invoice-router") {
    const preflight=await api("/v1/public/orders/"+encodeURIComponent(orderId));
    assertPayableOrder(order,preflight);
    const calls=routerCheckoutCalls(preflight);
    const allowance=async()=>BigInt(await wallet.request({method:"eth_call",params:[{to:BASE_USDC_ADDRESS,data:calls.allowance},"latest"]}));
    let approved=await allowance();
    if (approved!==0n && approved!==BigInt(order.amountAtomic)) throw new Error(t("router.reset"));
    if (approved===0n) {
      const beforeApproval=await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
      assertPayableOrder(order,beforeApproval);
      routerCheckoutCalls(beforeApproval);
      await quoteRouterFee({from:payer,...calls.approve,value:"0x0"}, "approve");
      const approvalOrder=await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
      assertPayableOrder(order,approvalOrder);
      routerCheckoutCalls(approvalOrder);
      await assertCurrentWallet(wallet,order.chainId,payer);
      setStatus(t("router.approve"));
      const approval=await wallet.request({method:"eth_sendTransaction",params:[{from:payer,...calls.approve,value:"0x0"}]});
      let receipt=null;
      for(let i=0;i<60&&!receipt;i++){
        receipt=await wallet.request({method:"eth_getTransactionReceipt",params:[approval]});
        if(!receipt) await new Promise(resolve=>setTimeout(resolve,2000));
      }
      if(!receipt||receipt.status!=="0x1") throw new Error(t("router.approval.pending"));
      approved=await allowance();
      if(approved!==BigInt(order.amountAtomic)) throw new Error(t("router.reset"));
    }
    const fresh=await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
    assertPayableOrder(order,fresh);
    const freshCalls=routerCheckoutCalls(fresh);
    await quoteRouterFee({from:payer,...freshCalls.pay,value:"0x0"}, "pay", wallet);
    const paymentOrder=await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
    assertPayableOrder(order,paymentOrder);
    routerCheckoutCalls(paymentOrder);
    await assertCurrentWallet(wallet,order.chainId,payer);
    setStatus(t("router.pay"));
    const hash=await wallet.request({method:"eth_sendTransaction",params:[{from:payer,...freshCalls.pay,value:"0x0"}]});
    txInput.value=hash; rememberHash(hash); await submitTransaction(hash, wallet); return;
  }
  const data = encodeErc20Transfer(order.recipient, order.amountAtomic);
  const transaction = { from: payer, to: order.tokenAddress, value: "0x0", data };
  setStatus(t("fee.calculating"));
  try {
    if (order.environment === "production" && Number(order.chainId) === 8453) {
      const feeEstimate = await estimateBaseMainnetNativeFee(wallet, transaction);
      text("#fee-estimate", `≈ ${formatNativeEthFee(feeEstimate.total)} ETH · ${t("fee.includes.base.l1")}`);
    } else if (order.environment === "production" && Number(order.chainId) === 5042) {
      const fee = await estimateEvmNativeFee(wallet, transaction);
      text("#fee-estimate", `≈ ${formatTokenAmount(fee, 18)} USDC`);
    } else {
      const estimatedFeeWei = await estimateEvmNativeFee(wallet, transaction);
      text("#fee-estimate", `≈ ${formatTokenAmount(estimatedFeeWei, 18)} ${t("testnet.nativeGas")}`);
    }
    setStatus(t("fee.review"));
  } catch {
    text("#fee-estimate", t("fee.unavailable"));
    setStatus(t("fee.unavailable.status"), "error");
    if (order.environment === "production") throw new Error(t("fee.unavailable.status"));
  }
  const fresh = await api(`/v1/public/orders/${encodeURIComponent(orderId)}`);
  try { assertPayableOrder(order, fresh); }
  catch { await loadOrder(); throw new Error(t("order.changed")); }
  try { await assertCurrentWallet(wallet,order.chainId,payer); }
  catch { throw new Error(t("wallet.wrong.payer")); }
  const hash = await wallet.request({ method: "eth_sendTransaction", params: [transaction] });
  txInput.value = hash;
  if (order.environment === "production") rememberHash(hash);
  await submitTransaction(hash, wallet);
}

async function quoteRouterFee(transaction, kind, wallet = selectedWalletProvider()) {
  setStatus(t("fee.calculating"));
  try {
    const estimate=await estimateBaseRouterNativeFee(wallet,transaction,order.routerAddress,kind);
    text("#fee-estimate", `${t(`router.fee.${kind}`)} ≈ ${formatNativeEthFee(estimate.total)} ETH · ${t("fee.includes.base.l1")}`);
    setStatus(t("fee.review"));
  } catch {
    text("#fee-estimate", t("fee.unavailable"));
    throw new Error(t("router.fee.unavailable"));
  }
}

async function submitTransaction(hash, wallet = selectedWalletProvider()) {
  if (verificationInFlight) return;
  verificationInFlight = true;
  try {
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error(t("tx.invalid"));
  let payerAuthorization;
  if (order.environment === "production") {
    if (cachedAuthorization?.hash !== hash.toLowerCase()) {
      if (!wallet) throw new Error(t("wallet.missing"));
      setStatus(t("authorization.request"));
      const signature = await requestPaymentAuthorization(wallet, order, hash);
      cachedAuthorization = { hash: hash.toLowerCase(), signature };
    }
    payerAuthorization = cachedAuthorization.signature;
  }
  setStatus(t("tx.verifying"));
  let result;
  try { result = await api(`/v1/public/orders/${encodeURIComponent(orderId)}/transactions`, {
    method: "POST",
    body: JSON.stringify({ transactionHash: hash, ...(payerAuthorization ? { payerAuthorization } : {}) }),
  }); } catch (error) {
    if (order.environment === "production" && error.status !== 503) cachedAuthorization = null;
    throw error;
  }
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
  finally { updatePayButton(); }
});

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  try { await submitTransaction(txInput.value.trim()); } catch (error) { setStatus(error.message || t("verify.failed"), "error"); }
  finally { checkButton.disabled = false; }
});

walletSelect.addEventListener("change", updatePayButton);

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
  updateWalletPickerLanguage();
  if (order) {
    try { await loadOrder(); }
    catch (error) { setStatus(error.message || t("load.failed"), "error"); }
  }
});

async function start() {
  applyCheckoutLanguage(language);
  await loadWalletProviders();
  const access = getOrderAccess();
  orderId = access.id;
  customerToken = access.token;
  // Keep the scoped capability out of the URL while allowing a reload of this tab.
  history.replaceState({ ajopCheckout: access }, "", `${location.pathname}${location.search}`);
  if (!apiBaseUrl || !/^https:\/\//i.test(apiBaseUrl)) throw new Error(t("api.https"));
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId) || !customerToken || !/^[A-Za-z0-9_-]{32,128}$/.test(customerToken)) {
    throw new Error(t("order.invalid"));
  }
  await loadOrder();
  const verifySubmittedPayment = () => {
    const recovering = order?.environment === "production" && order?.status === "expired" && cachedAuthorization?.hash === txInput.value.toLowerCase();
    if (document.visibilityState === "hidden" || (order?.status !== "pending" && !recovering)) return;
    const submittedHash = order.submittedTransactionHash;
    if (submittedHash) {
      txInput.value = submittedHash;
      if (order.environment === "production" && cachedAuthorization?.hash !== submittedHash.toLowerCase()) {
        setStatus(t("authorization.resume"), "info");
        return;
      }
      submitTransaction(submittedHash).catch(() => setStatus(t("verify.retry"), "info"));
    } else {
      if (order.environment === "production" && cachedAuthorization?.hash === txInput.value.toLowerCase()) {
        submitTransaction(txInput.value).catch(() => setStatus(t("verify.retry"), "info"));
      } else loadOrder().catch(() => {});
    }
  };
  window.setInterval(verifySubmittedPayment, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") verifySubmittedPayment();
  });
}

start().catch((error) => setStatus(error.message || t("load.failed"), "error"));
