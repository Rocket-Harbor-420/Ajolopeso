export const checkoutHtml = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pago de pedido · Ajolopeso</title><link rel="stylesheet" href="checkout-ui.css">
<script defer src="checkout-ui.js"></script></head><body><main>
<p class="brand">Ajolopeso · Pagos</p><h1>Revisa tu pedido</h1>
<p>Comprueba el importe, la red y el destinatario antes de confirmar en tu cartera.</p>
<section aria-label="Datos del pedido"><dl id="details"></dl></section>
<button id="connect" disabled>Conectar cartera</button>
<button id="pay" disabled>Enviar USDC desde mi cartera</button>
<p>La transferencia en Base requiere gas en ETH. Comprueba los datos en tu cartera. Si ya pagaste, usa el identificador de la transacción para verificarla.</p>
<label for="hash">Identificador de transacción</label>
<input id="hash" autocomplete="off" spellcheck="false" placeholder="0x…">
<button id="verify" disabled>Firmar y verificar recibo</button>
<p id="status" role="status" aria-live="polite">Cargando pedido…</p>
<p>La firma del recibo vincula una transferencia existente con el pedido. No autoriza otra transferencia.</p>
</main></body></html>`;

export const checkoutStyle = `*{box-sizing:border-box}body{margin:0;background:#eaf3ed;color:#123b39;font:16px/1.55 system-ui,sans-serif}main{max-width:620px;margin:5vh auto;padding:clamp(20px,5vw,42px);background:#fff;border:1px solid #bfd5cb;border-radius:22px}.brand{font-weight:750;color:#226454}h1{line-height:1.1;font-size:clamp(2rem,6vw,3rem)}section{background:#eef6ef;padding:16px;border-radius:12px}dt{font-weight:700}dd{margin:0 0 12px;overflow-wrap:anywhere}button,input{font:inherit;padding:12px;border-radius:9px}button{background:#155b50;color:white;border:0;cursor:pointer;margin:8px 4px 0 0}button:disabled{opacity:.55;cursor:not-allowed}input{width:100%;border:1px solid #809e93}label{display:block;font-weight:700}:focus-visible{outline:3px solid #cf6348;outline-offset:3px}#status{font-weight:650}`;

function checkoutClient() {
  const base="/api/v1/production", tokenContract="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const params=new URLSearchParams(location.hash.slice(1)), id=params.get("id"), token=params.get("token");
  const el=id=>document.getElementById(id), status=s=>{el("status").textContent=s;};
  let order=null, account=null, busy=false, paymentUncertain=false;
  const validHash=s=>/^0x[0-9a-f]{64}$/i.test(s);
  const validAddress=s=>/^0x[0-9a-f]{40}$/i.test(s);
  const provider=()=>{if(!window.ethereum?.request) throw Error("wallet");return window.ethereum;};
  async function api(suffix="",body) {
    const response=await fetch(base+"/checkout/"+id+suffix,{method:body?"POST":"GET",
      headers:{authorization:"Checkout "+token,...(body?{"content-type":"application/json"}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    const data=await response.json();
    if(!response.ok) throw Error("request");
    return data;
  }
  function amount(raw) {
    const n=BigInt(raw);return (n/1000000n).toString()+"."+(n%1000000n).toString().padStart(6,"0");
  }
  function controls() {
    const hash=el("hash").value.trim();
    el("connect").disabled=busy||!order||order.status==="confirmed";
    el("pay").disabled=busy||paymentUncertain||!order?.canPay||!account||!!hash;
    el("verify").disabled=busy||!order||order.status==="confirmed"||!validHash(hash);
  }
  async function refresh() {
    const data=await api();order=data.order;
    if(order.chainId!==8453 || order.tokenAddress.toLowerCase()!==tokenContract.toLowerCase() ||
      !validAddress(order.recipient)|| !/^[1-9][0-9]*$/.test(order.amountAtomic)) throw Error("order");
    const entries=[["Importe",amount(order.amountAtomic)+" USDC"],["Red","Base Mainnet"],["Destinatario",order.recipient],
      ["Vence",new Date(order.expiresAt).toLocaleString()],["Estado",order.status]];
    el("details").replaceChildren();
    for(const [label,value] of entries) {
      const dt=document.createElement("dt"),dd=document.createElement("dd");
      dt.textContent=label;dd.textContent=value;el("details").append(dt,dd);
    }
    controls();
  }
  async function run(action) {
    if(busy)return;busy=true;controls();
    try{await action();}catch{status("No se pudo completar la operación. Revisa la cartera y el estado del pedido antes de reintentar.");}
    finally{busy=false;controls();}
  }
  async function connect() {
    const accounts=await provider().request({method:"eth_requestAccounts"});
    if(!validAddress(accounts?.[0]))throw Error("account");
    account=accounts[0];status("Cartera conectada.");
  }
  el("connect").onclick=()=>run(connect);
  el("hash").oninput=controls;
  el("pay").onclick=()=>run(async()=>{
    await refresh();if(!order.canPay||el("hash").value.trim())throw Error("closed");
    const p=provider();let chain=await p.request({method:"eth_chainId"});
    if(BigInt(chain)!==8453n) {
      await p.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x2105"}]});
      chain=await p.request({method:"eth_chainId"});
    }
    const accounts=await p.request({method:"eth_accounts"});
    if(BigInt(chain)!==8453n||!validAddress(accounts?.[0])||accounts[0].toLowerCase()!==account?.toLowerCase())throw Error("wallet");
    const data="0xa9059cbb"+order.recipient.slice(2).toLowerCase().padStart(64,"0")+
      BigInt(order.amountAtomic).toString(16).padStart(64,"0");
    status("Confirma el importe y el destinatario en tu cartera.");
    paymentUncertain=true;
    try{sessionStorage.setItem("ajop-pending-"+id,"1");}catch{}
    let hash;
    try { hash=await p.request({method:"eth_sendTransaction",params:[{from:account,to:tokenContract,data,value:"0x0"}]}); }
    catch(error) {
      if(error?.code===4001){paymentUncertain=false;try{sessionStorage.removeItem("ajop-pending-"+id);}catch{}}
      throw error;
    }
    if(!validHash(hash))throw Error("hash");
    el("hash").value=hash;
    try{sessionStorage.setItem("ajop-payment-"+id,hash);sessionStorage.removeItem("ajop-pending-"+id);}catch{}
    status("Transferencia enviada. Conserva el identificador y verifica el recibo.");
  });
  el("verify").onclick=()=>run(async()=>{
    const hash=el("hash").value.trim();if(!validHash(hash))throw Error("hash");
    const p=provider(),accounts=await p.request({method:"eth_requestAccounts"});
    if(!validAddress(accounts?.[0]))throw Error("account");
    const {message}=await api("/authorization",{transactionHash:hash});
    const bytes=new TextEncoder().encode(message);
    const hex="0x"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
    const signature=await p.request({method:"personal_sign",params:[hex,accounts[0]]});
    const result=await api("/verify",{transactionHash:hash,payerAuthorization:signature});
    await refresh();
    status(result.order.status==="confirmed"?"Pago confirmado y conciliado.":"Pago pendiente de confirmación. Verifica de nuevo más tarde sin repetir la transferencia.");
  });
  if(!/^[a-f0-9-]{36}$/i.test(id||"")||!/^[a-f0-9]{64}$/i.test(token||"")) {
    status("El enlace de pedido está incompleto. Solicita un enlace válido al comercio.");return;
  }
  try{el("hash").value=sessionStorage.getItem("ajop-payment-"+id)||"";paymentUncertain=!!sessionStorage.getItem("ajop-pending-"+id);}catch{}
  run(async()=>{await refresh();status(order.status==="confirmed"?"Pago confirmado.":paymentUncertain?"Revisa el historial de tu cartera y verifica la transacción antes de enviar otro pago.":order.canPay?"Pedido listo para revisar.":"El pedido no admite nuevos pagos. Si ya pagaste, verifica el recibo.");});
}
export const checkoutScript = "(" + checkoutClient.toString() + ")();";
