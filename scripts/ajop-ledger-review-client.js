const $ = id => document.getElementById(id);
const expectedFrom = "0x556ca364ea9512fca9e501349630eff15f16b9a9";
const expectedTo = "0x163665c04d4355db1424d480e19417a0ac97f2ab";
let current, account, busy = false, submitted = false;
const status = message => { $("status").textContent = message; };
const update = () => {
  $("refresh").disabled = busy || submitted;
  $("connect").disabled = busy || submitted;
  $("submit").disabled = busy || submitted || !current || !account || Date.parse(current.quote.expiresAt) <= Date.now();
};
const request = async path => {
  const options = path === "/quote" ? { method: "POST", headers: { "X-Ajop-Review": "1" } } : {};
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok) throw Error(body.error || "Error de cotización.");
  return body;
};
const render = result => {
  const { quote: q, config: c } = result;
  const tx = q.unsignedTransaction;
  if (q.chainId !== 8453 || tx.from.toLowerCase() !== expectedFrom || tx.to.toLowerCase() !== expectedTo ||
      tx.value !== "0x0" || Date.parse(q.expiresAt) <= Date.now()) throw Error("La cotización no coincide con el lanzamiento autorizado.");
  const rows = [
    ["Red", "Base Mainnet · 8453"], ["Remitente", tx.from], ["Coordinador", tx.to],
    ["Valor", "0 ETH"], ["Techo estimado de coste", q.estimatedTotalEth + " ETH"],
    ["Nonce", q.nonce], ["Bloque finalizado", q.block], ["Caduca", q.expiresAt],
    ["Beneficiario libre y equipo bloqueado", c.operatorRecipient + " / " + c.teamBeneficiary],
    ["Destinatario LP", c.lpRecipient], ["Control de venta", c.saleOwner],
    ["Gobernanza", c.votingSeconds + " s de voto · " + c.executionDelaySeconds + " s de demora · " + c.quorumBps + " bps de cuórum"],
    ["Hash de datos", q.dataKeccak256], ["Gas", tx.gas], ["Tarifas máximas", tx.maxFeePerGas + " / " + tx.maxPriorityFeePerGas]
  ];
  $("details").replaceChildren();
  for (const [label, value] of rows) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = label; dd.textContent = value;
    $("details").append(dt, dd);
  }
  $("data").textContent = tx.data;
};
$("refresh").onclick = async () => {
  busy = true; current = undefined; update(); status("Verificando Base y simulando la llamada...");
  try { const result = await request("/quote"); render(result); current = result; status("Cotización lista. Revisa los datos antes de solicitar la firma."); }
  catch (e) { status(e.message); }
  finally { busy = false; update(); }
};
$("connect").onclick = async () => {
  busy = true; account = undefined; update();
  try {
    if (!window.ethereum) throw Error("No se detectó una cartera EVM en este navegador. Usa una cartera compatible con Ledger.");
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    const chain = await window.ethereum.request({ method: "eth_chainId" });
    if (chain.toLowerCase() !== "0x2105" || accounts[0]?.toLowerCase() !== expectedFrom)
      throw Error("Selecciona Base Mainnet y la cuenta Ledger del remitente indicado.");
    account = accounts[0]; status("Cuenta y red coinciden. Revisa la cotización.");
  } catch (e) { status(e.message); }
  finally { busy = false; update(); }
};
$("submit").onclick = async () => {
  if (busy || submitted || !current || !account) return;
  busy = true; update();
  try {
    const latest = await request("/current");
    if (JSON.stringify(latest.quote) !== JSON.stringify(current.quote) || Date.parse(current.quote.expiresAt) <= Date.now())
      throw Error("La cotización cambió o caducó. Obtén una nueva antes de firmar.");
    render(latest);
    const chain = await window.ethereum.request({ method: "eth_chainId" });
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    if (chain.toLowerCase() !== "0x2105" || accounts[0]?.toLowerCase() !== expectedFrom)
      throw Error("Cambió la cuenta o la red. Conecta de nuevo.");
    const tx = current.quote.unsignedTransaction;
    submitted = true;
    status("Revisa la solicitud en la cartera y en Ledger. Confirma solo si los datos y la comisión coinciden.");
    const hash = await window.ethereum.request({ method: "eth_sendTransaction", params: [tx] });
    status("Hash devuelto por la cartera: " + hash + ". Falta verificar finalidad en Base.");
  } catch (e) {
    status(e.message + (submitted ? " Comprueba la actividad de la cartera antes de volver a intentar." : ""));
    if (!submitted) current = undefined;
  } finally { busy = false; update(); }
};
setInterval(update, 1000);
update();
