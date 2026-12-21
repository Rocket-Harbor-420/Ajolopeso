import { paymentAuthorizationMessage } from "./lib/payment-authorization.js";
import { CHECKOUT_EN } from "./lib/checkout-i18n.js";
import { createCheckoutRecovery } from "./lib/checkout-recovery.js";
export const CHECKOUT_HTML = String.raw`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Pago USDC · Ajolopeso</title>
<style>.row[hidden],.link[hidden]{display:none}:root{--ink:#173b39;--muted:#526f6d;--teal:#087f78;--line:#d8e6e1;--bg:#f4faf6;--white:#fff;--warn:#fff0d4;--bad:#9a3927}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:660px;margin:6vh auto;padding:0 16px}.card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:26px;box-shadow:0 12px 40px #173b3910}h1{font-size:1.65rem;margin:0 0 8px}.muted{color:var(--muted)}.tag{display:inline-block;border-radius:999px;padding:6px 11px;background:#e2f1ed;font-size:.88rem;font-weight:750;margin-bottom:16px}.warning{background:var(--warn);border:1px solid #e5ca8b;border-radius:11px;padding:13px;margin:16px 0}.panel{margin:18px 0;border-top:1px solid var(--line);padding-top:14px}.row{display:grid;grid-template-columns:140px 1fr;gap:12px;padding:8px 0;border-bottom:1px solid #edf3f0}.label{color:var(--muted)}.value{overflow-wrap:anywhere;font-weight:650}.amount{font-size:2rem;font-weight:850;letter-spacing:-.04em;margin:12px 0}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}button,input{font:inherit}button{border:0;border-radius:10px;background:var(--teal);color:#fff;padding:12px 16px;font-weight:750;cursor:pointer}button.secondary{background:#e7f1ed;color:var(--ink)}button:disabled{opacity:.52;cursor:not-allowed}input{width:100%;border:1px solid #aac3bb;border-radius:9px;padding:11px;color:var(--ink)}.message{min-height:1.5rem;color:var(--bad);overflow-wrap:anywhere}.success{color:#176b55}.small{font-size:.92rem}.link{display:inline-block;margin-top:10px;color:#066d67;font-weight:700}code{overflow-wrap:anywhere}@media(max-width:520px){main{margin:18px auto}.card{padding:20px}.row{grid-template-columns:1fr;gap:1px}.amount{font-size:1.8rem}}</style></head>
<body><main><section class="card"><span class="tag">BASE · USDC</span><label style="float:right">Idioma / Language <select id="language"><option value="es">Español</option><option value="en">English</option></select></label><h1>Pago de comercio</h1><p class="muted">Revisa la cantidad, la red y el destinatario antes de confirmar en tu cartera.</p><div id="pause" class="warning" hidden></div><div id="loading" class="muted">Cargando los detalles de la orden…</div><div id="details" hidden><div id="amount" class="amount"></div><div class="panel"><div class="row"><div class="label">Comercio</div><div id="merchant-name" class="value"></div></div><div id="description-row" class="row" hidden><div class="label">Concepto</div><div id="order-description" class="value"></div></div><div class="row"><div class="label">Red</div><div class="value">Base mainnet</div></div><div class="row"><div class="label">Activo</div><div class="value">USDC nativo · 6 decimales</div></div><div class="row"><div class="label">Destinatario</div><div id="recipient" class="value"></div></div><div class="row"><div class="label">Estimación de tarifa de red</div><div id="fee" class="value">Conecta tu cartera para estimarla</div></div><p class="small muted">Estimación con el coste actual de ejecución L2, un límite superior de tarifa L1 y la tarifa de operador; la tarifa final puede variar. La cartera muestra el total antes de confirmar.</p><div class="row"><div class="label">Estado de la orden</div><div id="payment-state" class="value" aria-live="polite"></div></div><div class="row"><div class="label">Orden</div><div id="order-id" class="value"></div></div><div class="row"><div class="label">Vence</div><div id="expires" class="value"></div></div></div><p id="payment-notice" class="small muted">La transferencia se envía desde tu cartera directamente al comercio. No se solicita una aprobación de tokens ni una frase de recuperación. Las transferencias confirmadas no se pueden revertir.</p><div class="actions"><button id="pay" disabled>Pagar con cartera</button><button id="refresh-status" class="secondary">Actualizar estado</button></div><a id="refund-explorer" class="link" hidden target="_blank" rel="noopener noreferrer">Ver devolución en BaseScan</a><div class="panel"><label for="tx">¿Ya enviaste una transferencia? Pega su hash para comprobarla.</label><input id="tx" autocomplete="off" spellcheck="false" placeholder="0x…"><div class="actions"><button id="verify" class="secondary" disabled>Verificar recibo</button></div></div><p id="message" class="message" role="status" aria-live="polite"></p><a id="explorer" class="link" hidden target="_blank" rel="noopener noreferrer">Ver transacción en BaseScan</a></div></section></main>
<script>
const paymentAuthorizationMessage = ${paymentAuthorizationMessage.toString()};
const createCheckoutRecovery = ${createCheckoutRecovery.toString()};
const recovery = createCheckoutRecovery({session:()=>window.sessionStorage,shared:()=>window.localStorage,path:location.pathname});
const english = ${JSON.stringify(CHECKOUT_EN)};
english["Comercio"]="Merchant";english["Concepto"]="Description";
Object.assign(english,{"Estado de la orden":"Order status","Actualizar estado":"Refresh status","Ver devolución en BaseScan":"View refund on BaseScan","Pendiente de pago":"Awaiting payment","En revisión":"Under review","Confirmado":"Confirmed","Vencido":"Expired","Cancelado":"Cancelled","Devolución solicitada":"Refund requested","Reembolsado":"Refunded","Estado desconocido":"Unknown status","El recibo ya está asociado o la orden cambió. No vuelvas a pagar; consulta al comercio.":"The receipt is already associated or the order changed. Do not pay again. Contact the merchant."});
let language="es";
function translate(text){if(language!=="en")return text;return english[text]||text}
function setLanguage(next){
  if(next!=="es"&&next!=="en")return;
  const reverse=Object.fromEntries(Object.entries(english).map(([es,en])=>[en,es]));
  const walker=document.createTreeWalker(document.body,4);let node;
  while(node=walker.nextNode()){if(node.parentElement && ["merchant-name","order-description"].includes(node.parentElement.id))continue;const original=node.nodeValue.trim();const spanish=reverse[original]||original;
    const replacement=next==="en"?(english[spanish]||spanish):spanish;
    if(replacement!==original)node.nodeValue=node.nodeValue.replace(original,replacement);
  }
  language=next;document.documentElement.lang=next;
}
let token="",order=null,sentHash="",paymentBusy=false;const $=id=>document.getElementById(id),USDC="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",CHAIN="0x2105";
function amountLabel(v){const n=BigInt(v),w=n/1000000n,f=(n%1000000n).toString().padStart(6,"0");return w.toString()+"."+f+" USDC"}function ethFeeLabel(v){const n=BigInt(v),w=n/1000000000000000000n,f=(n%1000000000000000000n).toString().padStart(18,"0").replace(/0+$/,"");return f?w.toString()+"."+f:w.toString()}
function show(message,success=false){$("message").textContent=translate(message);$("message").className=success?"message success":"message"}
function canPay(){return Boolean(!sentHash&&recovery.read()===null&&order&&order.status==="pending"&&!order.paymentsPaused&&!order.submittedTransactionHash&&!order.transactionHash&&Date.parse(order.expiresAt)>Date.now()&&(order.paymentMethod!=="base-invoice-router"||order.routerState==="ready"))}
function showPaymentState(state){const labels={pending:"Pendiente de pago",in_review:"En revisión",confirmed:"Confirmado",expired:"Vencido",cancelled:"Cancelado",refund_requested:"Devolución solicitada",refunded:"Reembolsado"};$("payment-state").textContent=translate(labels[state]||"Estado desconocido")}
function refreshButtons(){ $("pay").disabled=paymentBusy||!canPay()||!window.ethereum; $("verify").disabled=paymentBusy||!order||!$("tx").value.trim();$("refresh-status").disabled=paymentBusy }
async function api(path,options={}){const res=await fetch(path,{...options,headers:{Authorization:"Bearer "+token,...(options.headers||{})},cache:"no-store",credentials:"same-origin"});const body=await res.json();if(!res.ok){const error=new Error(body.error||("HTTP "+res.status));error.code=body.error;throw error}return body}
async function load(){try{if(!token)throw new Error("El enlace de pago no contiene su código de acceso. Solicita al comercio que te comparta el enlace completo.");const fresh=await api("/v1/public/orders/"+encodeURIComponent(location.pathname.split("/").pop()));if(paymentBusy)return;order=fresh;if(order.paymentMethod==="base-invoice-router"){$("payment-notice").textContent=translate("Este pago requiere una autorización de USDC por el importe exacto y después el pago de la factura. Revisa ambas solicitudes en tu cartera.");if(order.routerState!=="ready")show("La factura del contrato aún no está disponible para pago. Recarga cuando el comercio confirme su registro.")}$("loading").hidden=true;$("details").hidden=false;$("amount").textContent=amountLabel(order.amountAtomic);$("recipient").textContent=order.recipient;$("merchant-name").textContent=order.merchantName||translate("Comercio");$("order-description").textContent=order.description||"";$("description-row").hidden=!order.description;showPaymentState(order.paymentState||order.status);const refundLink=$("refund-explorer");refundLink.hidden=true;if(order.paymentState==="refunded"&&/^0x[0-9a-fA-F]{64}$/.test(order.refundTransactionHash||"")){refundLink.href="https://basescan.org/tx/"+order.refundTransactionHash;refundLink.hidden=false}$("order-id").textContent=order.id;$("expires").textContent=new Date(order.expiresAt).toLocaleString();if(order.paymentsPaused){$("pause").hidden=false;$("pause").textContent=translate("El servicio está pausado y no acepta pagos en este momento. No envíes fondos.")}if(order.paymentState==="in_review"&&order.submittedTransactionHash){$("tx").value=order.submittedTransactionHash;show("Ya hay una transacción enviada para esta orden. Comprueba ese mismo hash; no pagues otra vez.")}else if(order.status==="expired")show("La orden venció. Pide al comercio que emita una nueva.");else if(order.status==="confirmed"){show(order.paymentState==="refunded"?"Reembolsado":order.paymentState==="refund_requested"?"Devolución solicitada":"Pago confirmado en Base.",true);if(order.transactionHash)showTx(order.transactionHash)}else if(order.submittedTransactionHash){$("tx").value=order.submittedTransactionHash;show("Ya hay una transacción enviada para esta orden. Comprueba ese mismo hash; no pagues otra vez.")}
const local=recovery.read();
if(order.status!=="confirmed"&&!order.submittedTransactionHash){
  if(local?.phase==="hash"){showTx(local.hash);show("Hay una transacción registrada en este navegador. Comprueba el mismo hash; no vuelvas a pagar.")}
  else if(local?.phase==="requesting")show("El resultado del pago es incierto. Revisa la actividad de tu cartera y pega el hash antes de continuar.");
  else if(local?.phase==="unavailable")show("El almacenamiento del navegador no está disponible. No se puede iniciar un pago seguro.");
}
refreshButtons()}catch(e){$("loading").textContent=e.message;show(e.message)}}
function showTx(hash){recovery.record(hash);sentHash=hash;$("tx").value=hash;const a=$("explorer");a.href="https://basescan.org/tx/"+encodeURIComponent(hash);a.hidden=false}
async function sendPayment(provider,transaction){
  recovery.begin();
  try{
    const hash=await provider.request({method:"eth_sendTransaction",params:[transaction]});
    if(!/^0x[0-9a-fA-F]{64}$/.test(hash||""))throw Error("Resultado de pago desconocido. Revisa la actividad de tu cartera.");
    showTx(hash);
    return hash;
  }catch(e){if(e?.code===4001)recovery.rejected();throw e}
}
async function verify(){const hash=$("tx").value.trim();if(!/^0x[0-9a-fA-F]{64}$/.test(hash)){show("Introduce un hash de transacción EVM válido.");return}showTx(hash);show("Confirma la firma de asociacion del recibo. Esta firma no autoriza transferencias.");try{if(!window.ethereum)throw new Error("Conecta la cartera que envio el pago.");const accounts=await window.ethereum.request({method:"eth_requestAccounts"});const account=accounts?.[0];if(!/^0x[0-9a-f]{40}$/i.test(account||""))throw new Error("Cuenta de cartera invalida.");const message=paymentAuthorizationMessage(order,hash);const hex="0x"+Array.from(new TextEncoder().encode(message),b=>b.toString(16).padStart(2,"0")).join("");const payerAuthorization=await window.ethereum.request({method:"personal_sign",params:[hex,account]});const result=await api("/v1/public/orders/"+encodeURIComponent(order.id)+"/transactions",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({transactionHash:hash,payerAuthorization})});showTx(hash);if(result.state==="confirmed"){order.status="confirmed";showPaymentState("confirmed");$("pay").disabled=true;show("Pago confirmado en Base. Guarda el hash como comprobante.",true)}else{order.submittedTransactionHash=hash;showPaymentState("in_review");$("pay").disabled=true;show("Transacción recibida; esperando finalización. No vuelvas a pagar. Confirmaciones: "+result.confirmations+" / "+result.requiredConfirmations,true)}}catch(e){if(e.code==="transaction_already_claimed"||e.code==="transaction_already_claimed_or_order_changed"){show("El recibo ya está asociado o la orden cambió. No vuelvas a pagar; consulta al comercio.");return}show(e.message+" Si ya confirmaste una transacción en la cartera, conserva su hash y vuelve a verificarlo; no envíes otro pago.")}refreshButtons()}
function routerInstructions(o){
  const validAddress=v=>typeof v==="string"&&/^0x[0-9a-f]{40}$/i.test(v)&&!/^0x0{40}$/i.test(v);
  if(!o||o.paymentMethod!=="base-invoice-router"||o.routerState!=="ready"||o.status!=="pending"||o.paymentsPaused||o.submittedTransactionHash||
    !Number.isFinite(Date.parse(o.expiresAt))||Date.parse(o.expiresAt)<=Date.now()||Number(o.chainId)!==8453||
    String(o.tokenAddress).toLowerCase()!==USDC.toLowerCase()||!validAddress(o.routerAddress)||!validAddress(o.expectedPayer)||
    !/^0x[0-9a-f]{64}$/i.test(o.orderHash||"")||!/^[1-9][0-9]*$/.test(o.amountAtomic||"")||BigInt(o.amountAtomic)>1000000000000n)throw Error("La orden cambio. No se envio la transferencia.");
  const router=o.routerAddress.toLowerCase(), amount=BigInt(o.amountAtomic).toString(16).padStart(64,"0");
  const approve={to:USDC,data:"0x095ea7b3"+router.slice(2).padStart(64,"0")+amount};
  const pay={to:router,data:"0x222ab347"+o.orderHash.slice(2).toLowerCase()};
  if(String(o.routerPayment?.approveExact?.to).toLowerCase()!==USDC.toLowerCase()||String(o.routerPayment?.approveExact?.data).toLowerCase()!==approve.data||
    String(o.routerPayment?.pay?.to).toLowerCase()!==router||String(o.routerPayment?.pay?.data).toLowerCase()!==pay.data)throw Error("La orden cambio. No se envio la transferencia.");
  return {approve,pay,allowance:"0xdd62ed3e"+o.expectedPayer.slice(2).toLowerCase().padStart(64,"0")+router.slice(2).padStart(64,"0")};
}
async function quoteRouterFee(provider,transaction,kind){
  const quantity=v=>{if(typeof v!=="string"||!/^0x[0-9a-f]+$/i.test(v))throw Error("No se pudo estimar el coste de esta operacion. Revisa las autorizaciones en tu cartera antes de reintentar.");return BigInt(v)};
  try{
    const oracle="0x420000000000000000000000000000000000000F";
    const [gas,block,priority]=await Promise.all([
      provider.request({method:"eth_estimateGas",params:[transaction]}),
      provider.request({method:"eth_getBlockByNumber",params:["latest",false]}),
      provider.request({method:"eth_maxPriorityFeePerGas"})]);
    const gasUnits=quantity(gas),baseFee=quantity(block?.baseFeePerGas),tip=quantity(priority);
    if(gasUnits===0n||baseFee===0n)throw Error("Invalid fee estimate");
    const [l1,operator]=await Promise.all([
      provider.request({method:"eth_call",params:[{to:oracle,data:"0xf1c7a58b"+BigInt(512).toString(16).padStart(64,"0")},"latest"]}),
      provider.request({method:"eth_call",params:[{to:oracle,data:"0x275aedd2"+gasUnits.toString(16).padStart(64,"0")},"latest"]})]);
    const total=gasUnits*(baseFee+tip)+quantity(l1)+quantity(operator);
    $("fee").textContent=translate(kind==="approve"?"Autorizacion":"Pago")+" ≈ "+ethFeeLabel(total)+" ETH (L2 + límite superior L1 + operador)";
  }catch{
    $("fee").textContent=translate("No disponible; revisa el coste total en tu cartera");
    throw Error("No se pudo estimar el coste de esta operacion. Revisa las autorizaciones en tu cartera antes de reintentar.");
  }
}
async function payRouter(){
  let broadcast=false;
  try{
    const calls=routerInstructions(order), payer=order.expectedPayer.toLowerCase(), provider=window.ethereum;
    const wallet=async()=>{const [chain,accounts]=await Promise.all([provider.request({method:"eth_chainId"}),provider.request({method:"eth_accounts"})]);
      if(chain.toLowerCase()!==CHAIN||accounts?.[0]?.toLowerCase()!==payer)throw Error("La red o la cuenta cambio. No se envio la transferencia.");};
    const live=async()=>{const fresh=await api("/v1/public/orders/"+encodeURIComponent(order.id));for(const k of ["id","chainId","tokenAddress","recipient","amountAtomic","expectedPayer","expiresAt","orderHash","routerAddress"])if((fresh[k]??null)!==(order[k]??null))throw Error("La orden cambio. No se envio la transferencia.");routerInstructions(fresh);};
    const accounts=await provider.request({method:"eth_requestAccounts"});
    if(accounts?.[0]?.toLowerCase()!==payer)throw Error("La red o la cuenta cambio. No se envio la transferencia.");
    const chain=await provider.request({method:"eth_chainId"});
    if(chain.toLowerCase()!==CHAIN)await provider.request({method:"wallet_switchEthereumChain",params:[{chainId:CHAIN}]});
    await wallet();
    if(await provider.request({method:"eth_getCode",params:[payer,"latest"]})!=="0x")throw Error("Conecta una cuenta EVM externa compatible antes de pagar.");
    await live();
    const allowance=async()=>BigInt(await provider.request({method:"eth_call",params:[{to:USDC,data:calls.allowance},"latest"]}));
    let approved=await allowance(), amount=BigInt(order.amountAtomic);
    if(approved!==0n&&approved!==amount)throw Error("Revisa la autorizacion existente de USDC antes de continuar.");
    if(approved===0n){
      const balance=await provider.request({method:"eth_call",params:[{to:USDC,data:"0x70a08231"+payer.slice(2).padStart(64,"0")},"latest"]});
      if(BigInt(balance)<amount)throw Error("La cartera no tiene suficiente USDC nativo en Base.");
      await quoteRouterFee(provider,{from:payer,...calls.approve,value:"0x0"},"approve");
      await wallet();await live();show("Confirma la autorizacion exacta de USDC en tu cartera.");
      const approval=await provider.request({method:"eth_sendTransaction",params:[{from:payer,...calls.approve,value:"0x0"}]});
      let receipt=null;for(let i=0;i<60&&!receipt;i++){receipt=await provider.request({method:"eth_getTransactionReceipt",params:[approval]});if(!receipt)await new Promise(resolve=>setTimeout(resolve,2000));}
      if(!receipt||receipt.status!=="0x1"||await allowance()!==amount)throw Error("Revisa el estado de la autorizacion antes de continuar.");
    }
    await live();
    await quoteRouterFee(provider,{from:payer,...calls.pay,value:"0x0"},"pay");
    await live();await wallet();show("Revisa el pago de la factura en tu cartera.");
    const hash=await sendPayment(provider,{from:payer,...calls.pay,value:"0x0"});
    broadcast=true;showTx(hash);$("pay").disabled=true;await verify();
  }catch(e){show(e.message+(broadcast?" La transferencia pudo enviarse; verifica el mismo hash y no vuelvas a pagar.":" Revisa la actividad de tu cartera antes de reintentar."));}
  refreshButtons();
}
async function payUnlocked(){if(order?.paymentMethod==="base-invoice-router"){if(!window.ethereum){show("Abre este enlace en una cartera EVM compatible para pagar con Base.");return}if(!canPay()){show("Esta orden no está disponible para pago o el servicio está pausado.");return}return await payRouter();}if(!window.ethereum){show("Abre este enlace en una cartera EVM compatible para pagar con Base.");return}if(!canPay()){show("Esta orden no está disponible para pago o el servicio está pausado.");return}let broadcast=false;try{const accounts=await window.ethereum.request({method:"eth_requestAccounts"});const payer=accounts?.[0]?.toLowerCase();if(!/^0x[0-9a-f]{40}$/i.test(payer||""))throw new Error("La cartera no devolvió una cuenta.");if(order.expectedPayer&&payer!==order.expectedPayer.toLowerCase())throw new Error("Conecta la cartera que el comercio indicó para esta orden.");let chain=await window.ethereum.request({method:"eth_chainId"});if(chain.toLowerCase()!==CHAIN){await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:CHAIN}]});chain=await window.ethereum.request({method:"eth_chainId"});if(chain.toLowerCase()!==CHAIN)throw new Error("La cartera no cambió a Base. No se envió el pago.")}if(await window.ethereum.request({method:"eth_getCode",params:[payer,"latest"]})!=="0x")throw Error("Conecta una cuenta EVM externa compatible antes de pagar.");const data="0xa9059cbb"+order.recipient.slice(2).toLowerCase().padStart(64,"0")+BigInt(order.amountAtomic).toString(16).padStart(64,"0");const balance=await window.ethereum.request({method:"eth_call",params:[{to:USDC,data:"0x70a08231"+payer.slice(2).padStart(64,"0")},"latest"]});if(BigInt(balance)<BigInt(order.amountAtomic))throw new Error("La cartera no tiene suficiente USDC nativo en Base.");const sim=await window.ethereum.request({method:"eth_call",params:[{from:payer,to:USDC,value:"0x0",data},"latest"]});if(BigInt(sim)!==1n)throw new Error("La simulación de la transferencia no fue aceptada.");try{const gasOracle="0x420000000000000000000000000000000000000F";const l1Size="0xf1c7a58b"+BigInt(300).toString(16).padStart(64,"0");const [gas,native,block,priority]=await Promise.all([window.ethereum.request({method:"eth_estimateGas",params:[{from:payer,to:USDC,value:"0x0",data}]}),window.ethereum.request({method:"eth_getBalance",params:[payer,"latest"]}),window.ethereum.request({method:"eth_getBlockByNumber",params:["latest",false]}),window.ethereum.request({method:"eth_maxPriorityFeePerGas"})]);const gasHex=BigInt(gas).toString(16).padStart(64,"0");const [l1Fee,operatorFee]=await Promise.all([window.ethereum.request({method:"eth_call",params:[{to:gasOracle,data:l1Size},"latest"]}),window.ethereum.request({method:"eth_call",params:[{to:gasOracle,data:"0x275aedd2"+gasHex},"latest"]})]);const l2Fee=BigInt(gas)*(BigInt(block.baseFeePerGas)+BigInt(priority));const estimate=l2Fee+BigInt(l1Fee)+BigInt(operatorFee);$("fee").textContent=ethFeeLabel(estimate)+" ETH (L2 + límite superior L1 + operador)";if(BigInt(native)<estimate)$("fee").textContent+=" · saldo menor a la estimación"}catch{$("fee").textContent=translate("No disponible; revisa el coste total en tu cartera")}const live=await api("/v1/public/orders/"+encodeURIComponent(order.id));if(live.paymentsPaused||live.status!=="pending"||live.submittedTransactionHash||Date.parse(live.expiresAt)<=Date.now())throw new Error("La orden ya no admite pagos. No se envio la transferencia.");if(!Number.isFinite(Date.parse(live.expiresAt))||["id","chainId","tokenAddress","recipient","amountAtomic","expectedPayer","expiresAt","orderHash"].some(k=>(live[k]??null)!==(order[k]??null)))throw new Error("La orden cambio. No se envio la transferencia.");const finalChain=await window.ethereum.request({method:"eth_chainId"});const finalAccounts=await window.ethereum.request({method:"eth_accounts"});if(finalChain.toLowerCase()!==CHAIN||finalAccounts?.[0]?.toLowerCase()!==payer)throw new Error("La red o la cuenta cambio. No se envio la transferencia.");show("Revisa en tu cartera la red Base, el USDC, el importe y el destinatario.");const hash=await sendPayment(window.ethereum,{from:payer,to:USDC,value:"0x0",data});broadcast=true;showTx(hash);$("pay").disabled=true;await verify()}catch(e){if(broadcast)show(e.message+" La transferencia pudo enviarse; verifica el mismo hash y no vuelvas a pagar.");else show(e.message+" Si la cartera mostró un envío o el resultado fue incierto, revisa su actividad antes de intentar cualquier otra acción.")}refreshButtons()}
async function pay(){
  if(paymentBusy)return;paymentBusy=true;refreshButtons();
  try { await recovery.exclusive(navigator.locks, payUnlocked); }
  catch(error) { show(error.message); }
  finally { paymentBusy=false;refreshButtons(); }
}
async function verifyManually(){if(paymentBusy)return;paymentBusy=true;refreshButtons();try{await verify()}finally{paymentBusy=false;refreshButtons()}}
$("refresh-status").addEventListener("click",()=>{if(!paymentBusy)load()});$("language").addEventListener("change",event=>setLanguage(event.target.value));$("pay").addEventListener("click",pay);$("verify").addEventListener("click",verifyManually);$("tx").addEventListener("input",refreshButtons);window.addEventListener("storage",event=>{if(event.key===recovery.key){const state=recovery.read();if(state?.phase==="hash")showTx(state.hash);refreshButtons()}});
window.addEventListener("load",()=>{const params=new URLSearchParams(location.hash.slice(1));const access=recovery.access(params.get("t")||"");token=access.token;if(access.cached&&location.hash)history.replaceState(null,"",location.pathname+location.search);load()});
</script></body></html>`;
