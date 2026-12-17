export const ACCOUNTING_HTML = String.raw`<section class="card" style="margin-top:18px" aria-labelledby="accounting-title">
<h2 id="accounting-title">Contabilidad y conciliación</h2>
<p class="hint">Clasifica recibos confirmados y registra costes. Las clasificaciones son declaraciones del comercio y requieren evidencia. Los importes se expresan en unidades atómicas.</p>
<div class="actions"><button id="accounting-load" disabled>Consultar informe</button><button id="accounting-download" class="secondary" disabled>Descargar JSON</button></div>
<pre id="accounting-report" hidden></pre>
<h3>Registrar clasificación o coste</h3>
<label for="accounting-type">Tipo de registro</label><select id="accounting-type"><option value="receipt">Recibo confirmado</option><option value="expense">Coste</option></select>
<label for="accounting-id">ID de orden o coste</label><input id="accounting-id" placeholder="UUID">
<div class="actions"><button id="accounting-new-id" class="secondary" type="button">Nuevo ID de coste</button></div>
<label for="accounting-kind">Clase del recibo</label><select id="accounting-kind"><option value="internal_validation">Validación interna</option><option value="commercial">Venta comercial externa</option><option value="donation">Donación</option><option value="grant">Subvención</option><option value="investment">Inversión</option><option value="other">Otro origen externo</option></select>
<div id="expense-fields" hidden>
<label for="expense-state">Estado del coste</label><select id="expense-state"><option value="committed">Comprometido</option><option value="paid">Pagado</option><option value="cancelled">Cancelado</option></select>
<label for="expense-currency">Moneda</label><select id="expense-currency"><option>USDC</option><option>ETH</option><option>MXN</option><option>USD</option></select>
<label for="expense-amount">Importe en unidades atómicas</label><input id="expense-amount" inputmode="numeric" placeholder="10000 = 0.01 USDC">
<label for="expense-date">Fecha UTC ISO</label><input id="expense-date" placeholder="2026-12-17T00:00:00.000Z">
</div>
<label for="accounting-bucket">Destino de fondos</label><select id="accounting-bucket"><option value="general">General</option><option value="restricted">Restringido</option></select>
<label for="accounting-restriction">Referencia de restricción si aplica</label><input id="accounting-restriction" placeholder="Código de convenio">
<label for="accounting-evidence">Referencia de evidencia</label><input id="accounting-evidence" placeholder="Código de comprobante sin datos privados">
<label><input id="accounting-attest" type="checkbox" style="width:auto"> Confirmo que el registro corresponde a la evidencia indicada.</label>
<div class="actions"><button id="accounting-save" disabled>Registrar</button></div>
<p id="accounting-message" class="message" role="status" aria-live="polite"></p>
</section>`;
export const ACCOUNTING_SCRIPT = String.raw`
let accountingData=null, accountingAttempt=null;
function clearAccounting(){
  accountingData=null;accountingAttempt=null;$("accounting-report").hidden=true;$("accounting-report").textContent="";
  $("accounting-download").disabled=true;$("accounting-attest").checked=false;showError("accounting-message","");
}
$("accounting-type").addEventListener("change",()=>{
  const expense=$("accounting-type").value==="expense";
  $("expense-fields").hidden=!expense;$("accounting-kind").disabled=expense;
  $("accounting-id").value="";accountingAttempt=null;
});
$("accounting-new-id").addEventListener("click",()=>{
  $("accounting-type").value="expense";$("accounting-type").dispatchEvent(new Event("change"));
  $("accounting-id").value=crypto.randomUUID();$("expense-date").value=new Date().toISOString();
});
$("accounting-load").addEventListener("click",async()=>{
  try{
    const {body}=await request("/v1/merchant/accounting");
    accountingData=body;$("accounting-report").textContent=JSON.stringify(body.totals,null,2);
    $("accounting-report").hidden=false;$("accounting-download").disabled=false;
    showError("accounting-message",body.truncated?"Informe parcial. Los totales no están disponibles.":"Informe actualizado. Los saldos son contables y requieren conciliación.");
  }catch(e){showError("accounting-message",e.message)}
});
$("accounting-download").addEventListener("click",()=>{
  if(!accountingData)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(accountingData,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="ajolopeso-accounting.json";a.click();URL.revokeObjectURL(url);
});
$("accounting-save").addEventListener("click",async()=>{
  try{
    if(!$("accounting-attest").checked)throw new Error("Confirma la evidencia antes de registrar.");
    const type=$("accounting-type").value,id=$("accounting-id").value.trim(),bucket=$("accounting-bucket").value;
    const common={entryType:type,bucket,evidenceRef:$("accounting-evidence").value.trim()};
    if(bucket==="restricted")common.restrictionRef=$("accounting-restriction").value.trim();
    const body=type==="receipt"?{...common,orderId:id,kind:$("accounting-kind").value}:
      {...common,expenseId:id,state:$("expense-state").value,currency:$("expense-currency").value,
        amountAtomic:$("expense-amount").value.trim(),occurredAt:$("expense-date").value.trim()};
    const signature=JSON.stringify(body);
    if(!accountingAttempt||accountingAttempt.signature!==signature)accountingAttempt={signature,key:crypto.randomUUID()};
    await request("/v1/merchant/accounting/entries",{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":accountingAttempt.key},body:signature});
    accountingAttempt=null;$("accounting-attest").checked=false;
    showError("accounting-message","Registro guardado. Consulta el informe actualizado.");
  }catch(e){showError("accounting-message",e.message)}
});
`;
