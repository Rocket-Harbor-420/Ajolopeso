import { getEvmTestnet } from "./evm-testnets.js";
import { EVM_PAYMENT_NETWORKS, getEvmPaymentNetwork, isTokenAllowedForNetwork } from "./evm-payment-networks.js";
import { createMerchantCheckoutClient } from "./merchant-checkout.js";
import { requestPaymentAuthorization } from "./payment-authorization.js";

const ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
const ERC20_TRANSFER_SELECTOR = "a9059cbb";
const HTMLElementBase = globalThis.HTMLElement || class {};

function isAddress(value) {
  return /^0x[0-9a-fA-F]{40}$/.test(value ?? "");
}

function toAtomicAmount(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new Error("Token decimals must be an integer from 0 to 36.");
  }
  const input = String(value ?? "").trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(input)) {
    throw new Error("Amount must be a positive decimal value.");
  }
  const [whole, fraction = ""] = input.split(".");
  if (fraction.length > decimals) {
    throw new Error("Amount has more decimal places than the token supports.");
  }
  const scale = 10n ** BigInt(decimals);
  const fractionalUnits = fraction ? BigInt(fraction.padEnd(decimals, "0")) : 0n;
  const atomic = BigInt(whole) * scale + fractionalUnits;
  if (atomic <= 0n) throw new Error("Amount must be greater than zero.");
  return atomic;
}

function fromAtomicAmount(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36 || !/^\d+$/.test(String(value))) {
    throw new Error("The merchant order has invalid token amount metadata.");
  }
  const atomic = BigInt(value);
  if (atomic <= 0n) throw new Error("The merchant order amount must be greater than zero.");
  const scale = 10n ** BigInt(decimals);
  const whole = atomic / scale;
  const fraction = (atomic % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function encodeTransfer(recipient, amountAtomic) {
  if (!isAddress(recipient)) throw new Error("Recipient must be an EVM address.");
  if (amountAtomic <= 0n) throw new Error("Amount must be greater than zero.");
  return `0x${ERC20_TRANSFER_SELECTOR}${recipient.slice(2).toLowerCase().padStart(64, "0")}${amountAtomic.toString(16).padStart(64, "0")}`;
}

function makeElement(name, text) {
  const element = document.createElement(name);
  element.textContent = text;
  return element;
}

function checkoutErrorMessage(error) {
  const messages = {
    order_not_found: "This order link is invalid or has expired. Ask the merchant for a fresh payment link.",
    order_expired: "This order has expired. Ask the merchant to create a new payment request.",
    order_cancelled: "The merchant cancelled this order. Do not send a payment.",
    order_confirmed: "This order is already confirmed. Do not send another payment.",
    payments_paused: "The merchant has paused payments. No payment was accepted; contact the merchant.",
    chain_verification_temporarily_unavailable: "The merchant could not check the chain right now. Keep the transaction hash and do not pay again yet.",
    merchant_rate_limit_exceeded: "The payment service is busy. Wait briefly, then check this order again.",
  };
  return messages[error?.code] || error?.message || "The payment service could not complete this request.";
}

export class AjolopesoPay extends HTMLElementBase {
  static get observedAttributes() {
    return ["amount", "api-base-url", "asset-symbol", "chain-id", "customer-token", "decimals", "order-id", "recipient", "token-address"];
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `:host{display:inline-block;font:500 14px system-ui;color:#102f31}.box{display:grid;gap:8px;min-width:250px;padding:14px;border:1px solid #cbd8d2;border-radius:14px;background:#fffdf7}.details{overflow-wrap:anywhere}.pay{border:0;border-radius:999px;padding:10px 15px;background:#d6ff71;color:#082f33;font:700 14px system-ui;cursor:pointer}.pay:disabled{opacity:.55;cursor:wait}.status{min-height:1.25em;color:#425c58}`;
    this.box = document.createElement("div");
    this.box.className = "box";
    this.details = makeElement("div", "Payment details are not configured.");
    this.details.className = "details";
    this.button = makeElement("button", "Pay");
    this.button.className = "pay";
    this.button.type = "button";
    this.button.addEventListener("click", () => this.order?.submittedTransactionHash || this.lastSubmittedTransactionHash ? this.checkPaymentStatus() : this.pay());
    this.status = makeElement("div", "");
    this.status.className = "status";
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    this.status.setAttribute("aria-atomic", "true");
    this.order = null;
    this.checkoutClient = null;
    this.loadGeneration = 0;
    this.box.append(this.details, this.button, this.status);
    this.shadowRoot.append(style, this.box);
  }

  connectedCallback() {
    this.renderDetails();
    this.loadApiOrder();
  }

  attributeChangedCallback() {
    if (this.isConnected) {
      this.renderDetails();
      this.loadApiOrder();
    }
  }

  async loadApiOrder() {
    const apiBaseUrl = this.getAttribute("api-base-url");
    const customerToken = this.getAttribute("customer-token");
    if (!apiBaseUrl && !customerToken) return;
    const generation = ++this.loadGeneration;
    this.order = null;
    this.checkoutClient = null;
    this.renderDetails();
    if (!apiBaseUrl || !customerToken) {
      this.status.textContent = "Configure both api-base-url and customer-token to load this order.";
      return;
    }
    try {
      const client = createMerchantCheckoutClient({ apiBaseUrl, orderId: this.getAttribute("order-id"), customerToken });
      const order = await client.getOrder();
      if (generation !== this.loadGeneration) return;
      const binding = `${apiBaseUrl}\n${order.id}\n${order.orderHash || ""}`;
      if (this.boundOrder !== binding) {
        this.lastSubmittedTransactionHash = null;
        this.lastAuthorization = null;
        this.boundOrder = binding;
      }
      const network = getEvmPaymentNetwork(order.chainId, EVM_PAYMENT_NETWORKS);
      if (order.environment !== (network.environment || "testnet") || !isAddress(order.tokenAddress) || !isAddress(order.recipient)
        || !isTokenAllowedForNetwork(order.tokenAddress, network) || !Number.isInteger(order.tokenDecimals)
        || typeof order.tokenSymbol !== "string" || typeof order.paymentsPaused !== "boolean") {
        throw new Error("The merchant order contains unsupported or inconsistent payment details.");
      }
      fromAtomicAmount(order.amountAtomic, order.tokenDecimals);
      this.order = order;
      this.checkoutClient = client;
      this.status.textContent = order.paymentsPaused
        ? "Payments are paused by the merchant. No transaction was sent."
        : order.status === "pending" ? `Order loaded on ${network.name}. Review the details before paying.` : `This order is ${order.status} and cannot accept another payment.`;
      this.renderDetails();
    } catch (error) {
      if (generation !== this.loadGeneration) return;
      this.status.textContent = error?.message || "Could not load this merchant order.";
      this.renderDetails();
    }
  }

  renderDetails() {
    const order = this.order;
    const symbol = order?.tokenSymbol || this.getAttribute("asset-symbol") || "AJOP";
    const amount = order ? fromAtomicAmount(order.amountAtomic, order.tokenDecimals) : this.getAttribute("amount") || "";
    const token = order?.tokenAddress || this.getAttribute("token-address") || "";
    const recipient = order?.recipient || this.getAttribute("recipient") || "";
    const orderId = this.getAttribute("order-id") || "";
    this.details.textContent = `${amount} ${symbol} · ${recipient} · token ${token} · order ${orderId}`;
    this.button.textContent = `Pay ${amount || ""} ${symbol}`.trim();
    const apiConfigured = Boolean(this.getAttribute("api-base-url") || this.getAttribute("customer-token"));
    this.button.disabled = apiConfigured ? !order || order.status !== "pending" || order.paymentsPaused : false;
    if (order?.environment === "production" && ["pending", "expired"].includes(order.status) && (order.submittedTransactionHash || this.lastSubmittedTransactionHash)) this.button.disabled = false;
    if (order?.submittedTransactionHash || this.lastSubmittedTransactionHash) this.button.textContent = "Check payment status";
  }

  async pay() {
    this.button.disabled = true;
    this.status.textContent = "Check the network, asset, recipient and amount in your wallet.";
    try {
      const provider = globalThis.ethereum;
      if (!provider?.request) throw new Error("Connect an EVM wallet to continue.");

      const order = this.order;
      if ((this.getAttribute("api-base-url") || this.getAttribute("customer-token")) && !this.checkoutClient) {
        throw new Error("Load a valid merchant order before paying.");
      }
      if (order && (order.status !== "pending" || order.paymentsPaused || order.submittedTransactionHash)) throw new Error("This order cannot accept another payment right now. Use Check payment status or contact the merchant.");
      const token = order?.tokenAddress || this.getAttribute("token-address") || "";
      const recipient = order?.recipient || this.getAttribute("recipient") || "";
      const amount = order ? fromAtomicAmount(order.amountAtomic, order.tokenDecimals) : this.getAttribute("amount") || "";
      const orderId = this.getAttribute("order-id") || "";
      const symbol = order?.tokenSymbol || this.getAttribute("asset-symbol") || "AJOP";
      const chainId = Number(order?.chainId || this.getAttribute("chain-id") || ARBITRUM_SEPOLIA_CHAIN_ID);
      const decimals = Number(order?.tokenDecimals ?? this.getAttribute("decimals") ?? "18");

      if (!isAddress(token) || !isAddress(recipient)) throw new Error("Configure valid token and recipient addresses.");
      if (!orderId) throw new Error("A merchant order ID is required.");
      const network = order ? getEvmPaymentNetwork(chainId, EVM_PAYMENT_NETWORKS) : getEvmTestnet(chainId);
      if (!isTokenAllowedForNetwork(token, network)) throw new Error("The token is not approved for the selected network.");
      const chainHex = `0x${chainId.toString(16)}`;

      const amountAtomic = toAtomicAmount(amount, decimals);
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      const from = accounts?.[0];
      if (!isAddress(from)) throw new Error("The wallet did not return a valid account.");
      if (order?.environment === "production" && await provider.request({ method: "eth_getCode", params: [from, "latest"] }) !== "0x") {
        throw new Error("Production reconciliation requires a compatible personal-signing account. Do not pay from a contract wallet.");
      }
      if (order && order.expectedPayer && order.expectedPayer.toLowerCase() !== from.toLowerCase()) {
        throw new Error("Connect the wallet address assigned to this order.");
      }

      let activeChain = await provider.request({ method: "eth_chainId" });
      if (String(activeChain).toLowerCase() !== chainHex) {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
        activeChain = await provider.request({ method: "eth_chainId" });
      }
      if (String(activeChain).toLowerCase() !== chainHex) {
        throw new Error(`Switch the wallet to ${network.name} before paying.`);
      }

      this.status.textContent = "Confirm the transfer in your wallet. The order remains pending until the merchant verifies it.";
      const transactionHash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from, to: token, data: encodeTransfer(recipient, amountAtomic), value: "0x0" }],
      });
      if (typeof transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) {
        throw new Error("The wallet returned an invalid transaction hash. Check the wallet before retrying.");
      }

      this.lastSubmittedTransactionHash = transactionHash;
      this.status.textContent = `Submitted on ${network.name}; pending merchant-side confirmation.`;
      this.dispatchEvent(new CustomEvent("ajolopeso:payment-submitted", {
        bubbles: true,
        composed: true,
        detail: { chainId, orderId, token, recipient, amountAtomic: amountAtomic.toString(), symbol, transactionHash },
      }));
      if (this.checkoutClient) {
        this.status.textContent = "Transaction submitted. Waiting for the merchant server to verify it.";
        const authorization = await this.authorizeTransaction(transactionHash);
        const result = await this.checkoutClient.submitTransaction(transactionHash, authorization);
        const refreshed = await this.checkoutClient.getOrder();
        if (refreshed.id === orderId) this.order = refreshed;
        this.status.textContent = result.state === "confirmed" || refreshed.status === "confirmed"
          ? "Payment confirmed by the merchant server."
          : `Transaction recorded as ${String(result.state || "pending")}; the merchant is waiting for required confirmations. Use Check payment status to recheck this same transaction.`;
      }
    } catch (error) {
      if (error?.status === 422) this.lastAuthorization = null;
      this.status.textContent = this.lastSubmittedTransactionHash
        ? `${checkoutErrorMessage(error)} Transaction: ${this.lastSubmittedTransactionHash}. Do not submit another payment until its status is resolved.`
        : checkoutErrorMessage(error);
    } finally {
      this.renderDetails();
    }
  }

  async authorizeTransaction(transactionHash) {
    if (this.order?.environment !== "production") return undefined;
    if (this.lastAuthorization?.hash === transactionHash.toLowerCase()) return this.lastAuthorization.signature;
    this.status.textContent = "Sign the order reconciliation message with the sending account. This does not authorize another transfer.";
    const signature = await requestPaymentAuthorization(globalThis.ethereum, this.order, transactionHash);
    this.lastAuthorization = { hash: transactionHash.toLowerCase(), signature };
    return signature;
  }

  async checkPaymentStatus() {
    const transactionHash = this.lastSubmittedTransactionHash || this.order?.submittedTransactionHash;
    if (!this.checkoutClient || !transactionHash) {
      this.status.textContent = "No submitted transaction is available to check.";
      return;
    }
    this.button.disabled = true;
    this.status.textContent = `Checking transaction ${transactionHash} with the merchant server.`;
    try {
      let result;
      try {
        result = await this.checkoutClient.submitTransaction(transactionHash, await this.authorizeTransaction(transactionHash));
      } catch (error) {
        if (error?.code !== "order_confirmed") throw error;
      }
      const refreshed = await this.checkoutClient.getOrder();
      if (refreshed.id !== this.getAttribute("order-id")) throw new Error("The merchant returned a different order.");
      this.order = refreshed;
      if (refreshed.status === "confirmed" || result?.state === "confirmed") {
        this.status.textContent = "Payment confirmed by the merchant server.";
      } else {
        const progress = Number.isInteger(result?.confirmations) && Number.isInteger(result?.requiredConfirmations)
          ? ` (${result.confirmations}/${result.requiredConfirmations} confirmations)` : "";
        this.status.textContent = `Payment is still pending${progress}. The same transaction will be checked again; do not pay a second time.`;
      }
    } catch (error) {
      if (error?.status === 422) this.lastAuthorization = null;
      this.status.textContent = `${checkoutErrorMessage(error)} Transaction: ${transactionHash}. Do not submit another payment until its status is resolved.`;
    } finally {
      this.renderDetails();
    }
  }
}

if (globalThis.customElements && !customElements.get("ajolopeso-pay")) {
  customElements.define("ajolopeso-pay", AjolopesoPay);
}

export { ARBITRUM_SEPOLIA_CHAIN_ID, encodeTransfer, fromAtomicAmount, isAddress, toAtomicAmount };
