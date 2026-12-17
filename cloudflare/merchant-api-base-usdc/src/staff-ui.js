export const STAFF_HTML=String.raw`<section class="card" style="margin-top:18px" aria-labelledby="staff-title">
<h2 id="staff-title">Personal y permisos</h2>
<p class="hint">Solo la clave propietaria administra personal. Cada acceso tiene una clave propia. Consulta puede leer, análisis puede registrar contabilidad y operación puede gestionar órdenes y devoluciones.</p>
<label for="staff-label">Etiqueta del acceso</label><input id="staff-label" maxlength="80" placeholder="Equipo de conciliación">
<label for="staff-role">Rol</label><select id="staff-role"><option value="viewer">Consulta</option><option value="analyst">Análisis</option><option value="operator">Operación</option></select>
<div class="actions"><button id="staff-create" disabled>Crear acceso</button><button id="staff-load" class="secondary" disabled>Consultar accesos</button></div>
<label for="staff-select">Acceso</label><select id="staff-select"><option value="">Selecciona un acceso</option></select>
<div class="actions"><button id="staff-rotate" class="secondary" disabled>Rotar clave</button><button id="staff-revoke" class="secondary" disabled>Revocar acceso</button></div>
<label for="staff-key">Clave emitida una sola vez</label><input id="staff-key" type="password" autocomplete="off" readonly>
<div class="actions"><button id="staff-show" class="secondary" disabled>Mostrar u ocultar</button><button id="staff-clear" class="secondary" disabled>Borrar de pantalla</button></div>
<p id="staff-message" class="message" role="status" aria-live="polite"></p>
</section>`;
export const STAFF_SCRIPT=String.raw`
function clearStaffKey(){$("staff-key").value="";$("staff-key").type="password";$("staff-show").disabled=true;$("staff-clear").disabled=true}
function clearStaff(){clearStaffKey();$("staff-select").replaceChildren(new Option("Selecciona un acceso",""));showError("staff-message","")}
function showStaffKey(key){$("staff-key").value=key;$("staff-key").type="password";$("staff-show").disabled=false;$("staff-clear").disabled=false}
async function loadStaff(){
  const {body}=await request("/v1/merchant/staff");
  const select=$("staff-select");select.replaceChildren(new Option("Selecciona un acceso",""));
  for(const s of body.staff){const o=new Option(s.label+" · "+s.role+(s.revokedAt?" · revocado":""),s.id);o.disabled=!!s.revokedAt;select.append(o)}
}
$("staff-load").addEventListener("click",async()=>{try{await loadStaff();showError("staff-message","Accesos consultados.")}catch(e){showError("staff-message",e.message)}});
$("staff-create").addEventListener("click",async()=>{try{
  clearStaffKey();const {body}=await request("/v1/merchant/staff",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({label:$("staff-label").value.trim(),role:$("staff-role").value})});
  showStaffKey(body.apiKey);await loadStaff();showError("staff-message","Acceso creado. Guarda la clave en un almacén seguro antes de cerrar.");
}catch(e){showError("staff-message",e.message)}});
for(const action of ["rotate","revoke"])$("staff-"+action).addEventListener("click",async()=>{try{
  const id=$("staff-select").value;if(!id)throw new Error("Selecciona un acceso.");
  if(!confirm(action==="rotate"?"¿Rotar la clave y anular la anterior?":"¿Revocar este acceso?"))return;
  clearStaffKey();const {body}=await request("/v1/merchant/staff/"+id+"/"+action,{method:"POST"});
  if(body.apiKey)showStaffKey(body.apiKey);await loadStaff();showError("staff-message",action==="rotate"?"Clave rotada. Guárdala de forma segura.":"Acceso revocado.");
}catch(e){showError("staff-message",e.message)}});
$("staff-show").addEventListener("click",()=>{$("staff-key").type=$("staff-key").type==="password"?"text":"password"});
$("staff-clear").addEventListener("click",clearStaffKey);
`;
