export const OPERATIONS_HTML = String.raw`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Ajolopeso · Operaciones</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f8f5;color:#163b38;font:16px/1.5 system-ui,sans-serif}main{max-width:780px;margin:auto;padding:28px 18px 60px}section{background:white;border:1px solid #c9ded5;border-radius:14px;padding:20px;margin:16px 0}h1,h2{line-height:1.2}h2{font-size:1.2rem;margin-top:0}label{display:block;margin:12px 0 5px;font-weight:650}input:not([type=checkbox]){display:block;width:100%;padding:11px;border:1px solid #91ada2;border-radius:8px;font:inherit}button{background:#08766b;color:white;border:0;border-radius:8px;padding:11px 15px;font:inherit;font-weight:700;cursor:pointer;margin:6px 5px 0 0}button:disabled{opacity:.5;cursor:not-allowed}.warn{background:#fff2d6;padding:12px;border-radius:8px}.error{color:#942c1b}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#edf5f1;padding:12px;border-radius:8px}small{color:#46645a}a{color:#075e55}[hidden]{display:none!important}
</style></head><body><main><h1>Ajolopeso · Operaciones</h1>
<p class="warn">Consola de administración de Base / USDC. Las acciones afectan al servicio real. Nunca introduzcas claves privadas ni frases semilla.</p>
<section><h2>Acceso de operador</h2><label for="token">Credencial de operaciones</label>
<input id="token" type="password" autocomplete="off" spellcheck="false"><button id="connect">Conectar</button><button id="disconnect" disabled>Desconectar</button>
<p id="status" role="status" aria-live="polite">Sin conexión.</p></section>
<div id="controls" hidden><section><h2>Control de recepción</h2><p id="intake" aria-live="polite"></p>
<button id="pause">Pausar recepción</button><label for="activate">Para reanudar escribe ACTIVAR COBROS</label>
<input id="activate" autocomplete="off"><button id="resume" disabled>Reanudar recepción</button></section>
<section><h2>Esquema de facturas</h2><p>La migración opcional del router requiere recepción pausada. Las transferencias directas siguen disponibles con el esquema anterior.</p>
<label for="migration-confirm">Escribe MIGRAR FACTURAS para aplicar la migración</label><input id="migration-confirm" autocomplete="off">
<button id="migrate-router" disabled>Aplicar migración del router</button></section>
<section><h2>Conciliación del router</h2><p>Consulta el estado y revisa cada incidencia con la cadena y el historial del pedido.</p>
<button id="router-status">Consultar conciliación</button><p id="router-health" aria-live="polite"></p><div id="router-issues"></div>
<p>La resolución registra una revisión del operador. No acredita pagos ni envía fondos.</p>
<label for="issue-selection">Incidencia seleccionada</label><input id="issue-selection" readonly>
<label for="issue-evidence">Referencia de evidencia de la revisión</label><input id="issue-evidence" maxlength="128" autocomplete="off">
<label><input id="issue-confirm" type="checkbox"> Confirmo que revisé la incidencia y documenté su resolución.</label>
<button id="resolve-issue" disabled>Registrar resolución</button></section>
<section><h2>Alta de comercio</h2><label for="merchant-name">Nombre del comercio</label><input id="merchant-name" maxlength="120">
<label for="recipient">Dirección receptora Base</label><input id="recipient" spellcheck="false" autocomplete="off">
<label><input id="ownership" type="checkbox"> Confirmo que el comercio controla esta dirección y autorizó el alta.</label>
<button id="create-merchant" disabled>Crear comercio y emitir clave</button><p>La clave se muestra una sola vez. Guárdala directamente en el almacén seguro del comercio.</p>
<pre id="issued" hidden></pre></section>
<section><h2>Respaldo cifrado</h2><button id="backup">Crear respaldo</button><button id="list">Consultar respaldos</button><button id="more-backups" hidden>Ver más respaldos</button>
<div id="backups"></div><p>Los respaldos nuevos usan una transacción de lectura de D1. Verifica la restauración aislada antes de depender de ellos. Los respaldos anteriores pueden no ser atómicos.</p></section></div>
<p><a href="/merchant">Consola de comercio</a></p></main>
<script>
let token = '', intakePaused = false, selectedIssue = null;
const el = id => document.getElementById(id);
const status = message => { el('status').textContent = message; };
async function api(path, method = 'GET', body) {
  const response = await fetch(path, { method, redirect: 'error', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : {'Content-Type':'application/json'}) },
    ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Error HTTP ' + response.status); }
  return response;
}
function disconnect() { token=''; intakePaused=false; el('token').value=''; el('issued').textContent=''; el('issued').hidden=true;
  clearIssue(); el('router-issues').replaceChildren(); el('router-health').textContent='';
  el('backups').replaceChildren(); backupCursor=null; el('more-backups').hidden=true; el('controls').hidden=true; el('disconnect').disabled=true;
  el('activate').value=''; el('migration-confirm').value=''; el('migrate-router').disabled=true; el('ownership').checked=false; status('Sin conexión.'); }
async function refresh() { const data=await (await api('/v1/operations/payment-intake')).json(); intakePaused=data.paused;
  el('intake').textContent=data.paused ? 'Recepción en pausa.' : 'Recepción activa.';
  el('migrate-router').disabled=!intakePaused || el('migration-confirm').value!=='MIGRAR FACTURAS'; }
function guarded(fn) { return async () => { try { await fn(); } catch(error) { status(error.message || 'Error de operación.'); } }; }
function clearIssue() { selectedIssue=null; el('issue-selection').value=''; el('issue-evidence').value='';
  el('issue-confirm').checked=false; el('resolve-issue').disabled=true; }
function updateIssueButton() { el('resolve-issue').disabled=!selectedIssue || !el('issue-confirm').checked ||
  !/^[A-Za-z0-9][A-Za-z0-9._/-]{7,127}$/.test(el('issue-evidence').value.trim()); }
async function refreshRouter() {
  clearIssue(); const list=el('router-issues'); list.replaceChildren();
  const data=await (await api('/v1/operations/router-reconciliation')).json();
  el('router-health').textContent=!data.configured ? 'Router sin configurar.' :
    (data.ready ? 'Conciliación lista.' : 'Conciliación pendiente de revisión o sincronización.') +
    ' Última comprobación: '+(data.cursor?.checked_at || 'sin registro');
  for (const issue of data.issues || []) {
    const row=document.createElement('p'); row.textContent=issue.transaction_hash+' · '+issue.log_index+' · '+issue.reason;
    if (issue.resolved_at) row.textContent+=' · resuelta: '+issue.evidence_ref;
    else { const button=document.createElement('button'); button.textContent='Seleccionar para revisión';
      button.onclick=() => { clearIssue(); selectedIssue={transactionHash:issue.transaction_hash,logIndex:issue.log_index};
        el('issue-selection').value=issue.transaction_hash+' / '+issue.log_index; updateIssueButton(); }; row.append(button); }
    list.append(row);
  }
}
el('router-status').onclick=guarded(refreshRouter);
el('issue-evidence').oninput=updateIssueButton; el('issue-confirm').onchange=updateIssueButton;
el('resolve-issue').onclick=guarded(async () => {
  updateIssueButton(); if (el('resolve-issue').disabled || !selectedIssue) return;
  const body={...selectedIssue,evidenceRef:el('issue-evidence').value.trim()}; el('resolve-issue').disabled=true;
  await api('/v1/operations/router-reconciliation/resolve','POST',body); await refreshRouter();
  status('Resolución registrada. No se movieron fondos.');
});
el('connect').onclick=guarded(async () => {
  const value=el('token').value.trim(); if (!/^[A-Za-z0-9_-]{32,128}$/.test(value)) throw new Error('Credencial inválida.');
  token=value; el('token').value='';
  try { await refresh(); } catch(error) { disconnect(); throw error; }
  el('controls').hidden=false; el('disconnect').disabled=false; status('Operador conectado en memoria.');
});
el('disconnect').onclick=disconnect;
el('activate').oninput=() => { el('resume').disabled=el('activate').value !== 'ACTIVAR COBROS'; };
el('migration-confirm').oninput=() => { el('migrate-router').disabled=!intakePaused || el('migration-confirm').value!=='MIGRAR FACTURAS'; };
el('migrate-router').onclick=guarded(async () => {
  if (!intakePaused || el('migration-confirm').value!=='MIGRAR FACTURAS') return;
  el('migrate-router').disabled=true;
  try { const result=await (await api('/v1/operations/migrations/invoice-router','POST',{confirm:'MIGRAR FACTURAS'})).json();
    status(result.changed ? 'Migración aplicada. La recepción sigue pausada.' : 'El esquema ya estaba actualizado.'); }
  finally { el('migration-confirm').value=''; }
});
el('ownership').onchange=() => { el('create-merchant').disabled=!el('ownership').checked; };
el('pause').onclick=guarded(async () => { await api('/v1/operations/payment-intake','POST',{paused:true}); await refresh(); status('Recepción en pausa.'); });
el('resume').onclick=guarded(async () => { if (el('activate').value !== 'ACTIVAR COBROS') return;
  await api('/v1/operations/payment-intake','POST',{paused:false}); el('activate').value=''; el('resume').disabled=true; await refresh(); status('Recepción reanudada.'); });
el('create-merchant').onclick=guarded(async () => {
  if (!el('ownership').checked) return;
  const name=el('merchant-name').value.trim(), recipient=el('recipient').value.trim();
  if (name.length < 2 || !/^0x[0-9a-fA-F]{40}$/.test(recipient) || /^0x0{40}$/i.test(recipient)) throw new Error('Nombre o dirección inválidos.');
  el('create-merchant').disabled=true;
  try { const result=await (await api('/v1/operations/merchants','POST',{name,recipient,allowedOrigins:[]})).json();
    el('issued').textContent='ID: '+result.merchant.id+'\nDirección: '+result.merchant.recipient+'\nClave de comercio: '+result.apiKey;
    el('issued').hidden=false; el('ownership').checked=false; status('Comercio creado. Guarda la clave antes de desconectar.');
  } finally { el('create-merchant').disabled=!el('ownership').checked; }
});
el('backup').onclick=guarded(async () => { const result=await (await api('/v1/operations/backups','POST')).json(); status('Respaldo cifrado creado: '+result.objectKey); });
let backupCursor=null;
async function listBackupPage(append=false) {
  const result=await (await api('/v1/operations/backups'+(append && backupCursor ? '?cursor='+encodeURIComponent(backupCursor) : ''))).json();
  const list=el('backups'); if (!append) list.replaceChildren();
  for (const item of result.backups || []) { const row=document.createElement('p'), button=document.createElement('button');
    row.textContent=item.objectKey+' '; button.textContent='Descargar cifrado';
    button.onclick=guarded(async () => { const response=await api('/v1/operations/backups/download?key='+encodeURIComponent(item.objectKey));
      const url=URL.createObjectURL(await response.blob()), link=document.createElement('a'); link.href=url; link.download='ajolopeso-backup.json.enc'; link.click(); URL.revokeObjectURL(url); });
    row.append(button); list.append(row); }
  backupCursor=result.truncated ? result.cursor : null; el('more-backups').hidden=!backupCursor;
  status('Consulta de respaldos completada.');
}
el('list').onclick=guarded(async () => listBackupPage());
el('more-backups').onclick=guarded(async () => { if (backupCursor) await listBackupPage(true); });
</script></body></html>`;
