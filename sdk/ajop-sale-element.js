import { createPublicClient, createWalletClient, custom, decodeFunctionData, formatUnits, parseAbi, parseUnits } from "viem";
import { base } from "viem/chains";
import { prepareAjopPurchase } from "./ajop-sale-checkout.js";

const approvalAbi = parseAbi(["function approve(address,uint256) returns (bool)"]);
function nextOperation(plan) {
  const tx = plan.transactions[0];
  if (tx.data.startsWith("0x095ea7b3")) {
    const { args: [spender, amount] } = decodeFunctionData({ abi: approvalAbi, data: tx.data });
    return { key: tx.to + ":" + spender + ":" + amount, label: `Permiso de ${formatUnits(amount, 6)} ${plan.asset} para ${spender}.` };
  }
  return { key: "purchase:" + tx.to, label: "Siguiente operación: compra de AJOP en " + tx.to + "." };
}

export function parseSaleAmount(value, decimals, lot = 1n) {
  if (typeof value !== "string" || value.length > 80 || !/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value) ||
      (value.split(".")[1]?.length ?? 0) > decimals) throw Error("Importe inválido.");
  const amount = parseUnits(value, decimals);
  if (amount <= 0n || amount >= 2n ** 256n || amount % lot !== 0n) throw Error("Importe fuera del lote permitido.");
  return amount;
}

/** Mount only with an operator-verified deployment manifest. Each wallet transaction requires a separate click. */
export function mountAjopSaleCheckout(root, { manifest, provider = globalThis.ethereum }) {
  if (!root?.ownerDocument || !manifest || !provider?.request) throw Error("Se requieren un manifiesto y una cartera EIP-1193.");
  const doc = root.ownerDocument;
  const el = (tag, text) => { const node = doc.createElement(tag); if (text) node.textContent = text; return node; };
  const panel = el("section"), title = el("h2", "Comprar AJOP en Base"), form = el("form");
  const field = (label, input) => { const wrap = el("label", label + " "); wrap.append(input); form.append(wrap); };
  const amount = el("input"); amount.inputMode = "decimal"; amount.required = true; amount.placeholder = "100";
  const asset = el("select");
  for (const name of ["USDC", "USDT"]) { const option = el("option", name); option.value = name; asset.append(option); }
  const maximum = el("input"); maximum.inputMode = "decimal"; maximum.placeholder = "Máximo en USDT";
  field("Cantidad de AJOP", amount); field("Pagar con", asset); field("Máximo USDT", maximum);
  const review = el("button", "Conectar y revisar cotización"); review.type = "submit";
  const next = el("button", "Confirmar siguiente operación"); next.type = "button"; next.disabled = true;
  const status = el("p"); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
  form.append(review, next); panel.append(title, el("p", "Base Mainnet. La cartera cobra las comisiones de red en ETH."), form, status);
  root.replaceChildren(panel);
  const client = createPublicClient({ chain: base, transport: custom(provider) });
  const wallet = createWalletClient({ chain: base, transport: custom(provider) });
  let plan = null, revision = 0, busy = false, uncertain = false, destroyed = false;
  const show = message => { if (!destroyed) status.textContent = message; };
  const invalidate = () => { revision++; plan = null; next.disabled = true; };
  const updateAsset = () => { maximum.disabled = asset.value !== "USDT"; maximum.required = !maximum.disabled; };
  updateAsset();
  const onInput = () => { invalidate(); updateAsset(); if (!busy) show(""); };
  const onWalletChange = () => { invalidate(); if (!busy) show("La cartera cambió. Revisa la cotización de nuevo."); };
  form.addEventListener("input", onInput); form.addEventListener("change", onInput);
  provider.on?.("accountsChanged", onWalletChange); provider.on?.("chainChanged", onWalletChange);
  async function makePlan(account) {
    const ajopAmount = parseSaleAmount(amount.value.trim(), 18, 400_000_000_000_000n);
    const selected = asset.value;
    const maxUsdtIn = selected === "USDT" ? parseSaleAmount(maximum.value.trim(), 6) : undefined;
    const block = await client.getBlock();
    return prepareAjopPurchase({ client, manifest, buyer: account, asset: selected, ajopAmount, maxUsdtIn,
      deadline: selected === "USDT" ? block.timestamp + 300n : undefined });
  }
  function describe(p) {
    const payment = p.asset === "USDT" ? `máximo ${formatUnits(p.paymentLimit, 6)} USDT` : `${formatUnits(p.paymentLimit, 6)} USDC`;
    return `${formatUnits(p.ajopAmount, 18)} AJOP por ${payment}. Cuenta ${p.account}. ${nextOperation(p).label} Revisa cada solicitud en tu cartera.`;
  }
  async function onReview(event) {
    event.preventDefault(); if (busy || uncertain) return;
    invalidate(); busy = true; review.disabled = true;
    try {
      const [account] = await provider.request({ method: "eth_requestAccounts" });
      if (!account) throw Error("No hay una cuenta conectada.");
      const current = revision;
      const p = await makePlan(account);
      if (current !== revision || destroyed) return;
      plan = p; next.disabled = false; show(describe(p));
    } catch (error) { show(error.shortMessage || error.message || "No se pudo preparar la compra."); }
    finally { busy = false; review.disabled = uncertain; }
  }
  async function onNext() {
    if (!plan || busy || uncertain) return;
    const accepted = plan, current = revision; busy = true; next.disabled = true; review.disabled = true;
    let submitted = false;
    try {
      const [account] = await provider.request({ method: "eth_accounts" });
      if (!account || account.toLowerCase() !== accepted.account.toLowerCase()) throw Error("La cuenta cambió. Revisa de nuevo.");
      const fresh = await makePlan(account);
      if (current !== revision || destroyed) throw Error("La selección cambió. Revisa de nuevo.");
      if (fresh.asset !== accepted.asset || fresh.ajopAmount !== accepted.ajopAmount || fresh.paymentLimit !== accepted.paymentLimit ||
          nextOperation(fresh).key !== nextOperation(accepted).key) {
        plan = fresh; show("La cotización cambió. " + describe(fresh)); next.disabled = false; return;
      }
      const tx = fresh.transactions[0];
      show("Revisa la operación en tu cartera.");
      // If the wallet returns an error after a possible broadcast, require a fresh review.
      plan = null;
      uncertain = true;
      const hash = await wallet.sendTransaction({ account, chain: base, to: tx.to, data: tx.data, value: 0n });
      submitted = true; uncertain = true; show("Operación enviada " + hash + ". Esperando confirmación.");
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120000 });
      uncertain = false;
      if (receipt.status !== "success") throw Error("La operación falló en la red. Revisa la cotización.");
      if (fresh.transactions.length === 1) { show("Compra confirmada en Base: " + hash); return; }
      show("Permiso confirmado: " + hash + ". Revisa la siguiente operación.");
      const updated = await makePlan(account);
      plan = updated; next.disabled = false; show("Permiso confirmado. " + describe(updated));
    } catch (error) {
      plan = null;
      if (!submitted && (error.code === 4001 || error.cause?.code === 4001 || error.name === "UserRejectedRequestError")) uncertain = false;
      if (uncertain) show("No se pudo confirmar el resultado. Comprueba la transacción en tu cartera antes de recargar.");
      else show(error.shortMessage || error.message || "Revisa la cartera antes de volver a intentar.");
    } finally { busy = false; review.disabled = uncertain; }
  }
  form.addEventListener("submit", onReview); next.addEventListener("click", onNext);
  return () => {
    destroyed = true; invalidate();
    provider.removeListener?.("accountsChanged", onWalletChange); provider.removeListener?.("chainChanged", onWalletChange);
    form.removeEventListener("input", onInput); form.removeEventListener("change", onInput);
    form.removeEventListener("submit", onReview); next.removeEventListener("click", onNext); root.replaceChildren();
  };
}
