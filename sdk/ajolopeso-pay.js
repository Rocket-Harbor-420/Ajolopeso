const ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
const ARBITRUM_SEPOLIA_CHAIN_HEX = "0x66eee";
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

export class AjolopesoPay extends HTMLElementBase {
  static get observedAttributes() {
    return ["amount", "asset-symbol", "chain-id", "decimals", "order-id", "recipient", "token-address"];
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
    this.button.addEventListener("click", () => this.pay());
    this.status = makeElement("div", "");
    this.status.className = "status";
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    this.status.setAttribute("aria-atomic", "true");
    this.box.append(this.details, this.button, this.status);
    this.shadowRoot.append(style, this.box);
  }

  connectedCallback() {
    this.renderDetails();
  }

  attributeChangedCallback() {
    if (this.isConnected) this.renderDetails();
  }

  renderDetails() {
    const symbol = this.getAttribute("asset-symbol") || "AJOP";
    const amount = this.getAttribute("amount") || "";
    const token = this.getAttribute("token-address") || "";
    const recipient = this.getAttribute("recipient") || "";
    const orderId = this.getAttribute("order-id") || "";
    this.details.textContent = `${amount} ${symbol} · ${recipient} · token ${token} · order ${orderId}`;
    this.button.textContent = `Pay ${amount || ""} ${symbol}`.trim();
  }

  async pay() {
    this.button.disabled = true;
    this.status.textContent = "Check the network, asset, recipient and amount in your wallet.";
    try {
      const provider = globalThis.ethereum;
      if (!provider?.request) throw new Error("Connect an EVM wallet to continue.");

      const token = this.getAttribute("token-address") || "";
      const recipient = this.getAttribute("recipient") || "";
      const amount = this.getAttribute("amount") || "";
      const orderId = this.getAttribute("order-id") || "";
      const symbol = this.getAttribute("asset-symbol") || "AJOP";
      const chainId = Number(this.getAttribute("chain-id") || ARBITRUM_SEPOLIA_CHAIN_ID);
      const decimals = Number(this.getAttribute("decimals") || "18");

      if (!isAddress(token) || !isAddress(recipient)) throw new Error("Configure valid token and recipient addresses.");
      if (!orderId) throw new Error("A merchant order ID is required.");
      if (chainId !== ARBITRUM_SEPOLIA_CHAIN_ID) throw new Error("This prototype currently allows Arbitrum Sepolia only.");

      const amountAtomic = toAtomicAmount(amount, decimals);
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      const from = accounts?.[0];
      if (!isAddress(from)) throw new Error("The wallet did not return a valid account.");

      let activeChain = await provider.request({ method: "eth_chainId" });
      if (String(activeChain).toLowerCase() !== ARBITRUM_SEPOLIA_CHAIN_HEX) {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: ARBITRUM_SEPOLIA_CHAIN_HEX }] });
        activeChain = await provider.request({ method: "eth_chainId" });
      }
      if (String(activeChain).toLowerCase() !== ARBITRUM_SEPOLIA_CHAIN_HEX) {
        throw new Error("Switch the wallet to Arbitrum Sepolia before paying.");
      }

      this.status.textContent = "Confirm the transfer in your wallet. The order remains pending until the merchant verifies it.";
      const transactionHash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from, to: token, data: encodeTransfer(recipient, amountAtomic), value: "0x0" }],
      });
      if (typeof transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) {
        throw new Error("The wallet returned an invalid transaction hash. Check the wallet before retrying.");
      }

      this.status.textContent = "Submitted; pending merchant-side confirmation.";
      this.dispatchEvent(new CustomEvent("ajolopeso:payment-submitted", {
        bubbles: true,
        composed: true,
        detail: { chainId, orderId, token, recipient, amountAtomic: amountAtomic.toString(), symbol, transactionHash },
      }));
    } catch (error) {
      this.status.textContent = error?.message || "The wallet could not submit this payment.";
    } finally {
      this.button.disabled = false;
    }
  }
}

if (globalThis.customElements && !customElements.get("ajolopeso-pay")) {
  customElements.define("ajolopeso-pay", AjolopesoPay);
}

export { ARBITRUM_SEPOLIA_CHAIN_ID, encodeTransfer, isAddress, toAtomicAmount };
