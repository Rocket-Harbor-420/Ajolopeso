import { createPublicClient, createWalletClient, http, custom, keccak256, formatUnits, encodeFunctionData, parseAbiItem } from 'viem';
import { base } from 'viem/chains';
import { auctionAbi, tokenAbi, saleAbi, states, validConfig, validAddress, amountUnits, taskId, opening, action, calldata, fileHash } from './market.mjs';
import { setupFundingPlanner } from './funding-ui.mjs';

const $ = id => document.getElementById(id);
let lang = 'es', config, reader, account, wallet, prepared, busy = false, revision = 0;
const renderFunding = setupFundingPlanner(() => lang);
let bidScan = null;
const bidEvent = parseAbiItem('event Bid(uint256 indexed id,address indexed agent,uint256 amount)');
const tr = (es,en) => lang === 'es' ? es : en;
const message = s => { $('message').textContent = s; };
const localized = (id,es,en) => {
  const el = $(id); el.dataset.es = es; el.dataset.en = en; el.textContent = tr(es,en);
};
const status = (es,en) => localized('status',es,en);
const same = (a,b) => a.toLowerCase() === b.toLowerCase();
function clearReview() { prepared = null; $('review').hidden = true; }
function updateControls() { $('prepare').disabled = !account || busy; $('sign').disabled = busy || !prepared; }
function renderLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-es][data-en]').forEach(el => { el.textContent = el.dataset[lang]; });
  document.querySelectorAll('[data-href-es][data-href-en]').forEach(el => { el.href = lang === 'es' ? el.dataset.hrefEs : el.dataset.hrefEn; });
  $('language').textContent = lang === 'es' ? 'English' : 'Español';
}
function showFields() {
  const kind = $('kind').value;
  document.querySelectorAll('[data-for]').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(kind); });
}
async function verify() {
  if (!validConfig(config)) throw Error('Auction unavailable');
  if (await reader.getChainId() !== 8453) throw Error('Unexpected RPC chain');
  const code = await reader.getBytecode({address:config.auction});
  if (!code || !same(keccak256(code),config.runtimeCodeHash)) throw Error('Auction bytecode mismatch');
  const [ajop,usdc,sale] = await Promise.all(['ajop','usdc','sale'].map(functionName =>
    reader.readContract({address:config.auction,abi:auctionAbi,functionName})));
  if (!same(ajop,config.ajop) || !same(usdc,config.usdc) || !same(sale,config.sale)) throw Error('Auction dependencies mismatch');
  return reader.readContract({address:config.auction,abi:auctionAbi,functionName:'intakePaused'});
}
async function refresh() {
  const root = $('tasks'); delete root.dataset.es; delete root.dataset.en; root.replaceChildren();
  const count = await reader.readContract({address:config.auction,abi:auctionAbi,functionName:'taskCount'});
  if (!count) { root.textContent = tr('Todavía no hay tareas financiadas.','No funded tasks yet.'); return; }
  for (let id=count; id>0n && id>count-20n; id--) {
    const t = await reader.readContract({address:config.auction,abi:auctionAbi,functionName:'tasks',args:[id]});
    const row = document.createElement('article'); row.className = 'task';
    const title = document.createElement('strong'); title.textContent = `#${id} · ${states[Number(t[10])] ?? '?'}`;
    const details = document.createElement('div'); details.textContent = `${tr('Presupuesto','Budget')}: ${formatUnits(t[3],18)} AJOP · ${tr('Patrocinador','Sponsor')}: ${t[0]}`;
    const timing = document.createElement('div'); timing.textContent = `${tr('Cierre de ofertas','Bid deadline')}: ${new Date(Number(t[5])*1000).toISOString()} · ${tr('Árbitro','Resolver')}: ${t[1]}`;
    const hash = document.createElement('code'); hash.textContent = `${tr('Hash de términos','Terms hash')}: ${t[8]}`;
    const select = document.createElement('button'); select.type = 'button'; select.textContent = tr('Consultar ofertas','Inspect bids');
    select.addEventListener('click',() => { $('bid-id').value = String(id); scanBids(false); $('bid-id').scrollIntoView(); });
    row.append(title,details,timing,hash,document.createElement('br'),select); root.append(row);
  }
}
async function scanBids(older) {
  const root = $('bids');
  try {
    const id = taskId($('bid-id').value.trim());
    if (!older) { root.replaceChildren(); bidScan = {id,end:await reader.getBlockNumber()}; }
    if (!bidScan || bidScan.id !== id) throw Error(tr('Consulta primero la tarea.','Check the task first.'));
    $('load-bids').disabled = true; $('older-bids').disabled = true;
    const end = bidScan.end, start = end > 1999n ? end-1999n : 0n;
    const logs = await reader.getLogs({address:config.auction,event:bidEvent,args:{id},fromBlock:start,toBlock:end,strict:true});
    const range = document.createElement('p'); range.textContent = `${tr('Bloques','Blocks')} ${start}–${end} · ${logs.length} ${tr('ofertas','bids')}`; root.append(range);
    for (const log of logs) {
      const row = document.createElement('div'); row.className = 'task';
      row.textContent = `${log.args.agent} · ${formatUnits(log.args.amount,18)} AJOP · ${log.transactionHash}`;
      const use = document.createElement('button'); use.type='button'; use.textContent=tr('Preparar adjudicación','Prepare assignment');
      use.addEventListener('click',()=>{ $('kind').value='assign'; $('id').value=String(id); $('agent').value=log.args.agent; invalidate(); showFields(); $('operation').scrollIntoView(); });
      row.append(document.createElement('br'),use); root.append(row);
    }
    bidScan.end = start === 0n ? null : start-1n; $('older-bids').hidden = bidScan.end === null;
  } catch(e) { const error = document.createElement('p'); error.textContent = e.shortMessage ?? e.message; root.append(error); }
  finally { $('load-bids').disabled = false; $('older-bids').disabled = false; }
}
$('load-bids').addEventListener('click',()=>scanBids(false));
$('older-bids').addEventListener('click',()=>scanBids(true));
async function checkWallet() {
  if (!wallet || !account || await wallet.getChainId() !== 8453) throw Error(tr('Selecciona Base en tu cartera.','Select Base in your wallet.'));
  const accounts = await wallet.getAddresses();
  if (!accounts.some(a => same(a,account))) throw Error(tr('Reconecta la cartera.','Reconnect your wallet.'));
}
function invalidate() { revision++; clearReview(); updateControls(); }
$('language').addEventListener('click',() => {
  lang = lang === 'es' ? 'en' : 'es'; renderLanguage(); renderFunding(); invalidate();
  if (reader && validConfig(config)) refresh().catch(e => message(e.shortMessage ?? e.message));
});
$('operation').addEventListener('input',invalidate);
$('kind').addEventListener('change',showFields);
$('connect').addEventListener('click',async () => {
  try {
    if (!window.ethereum) throw Error(tr('No se detectó una cartera compatible.','No compatible wallet detected.'));
    wallet = createWalletClient({chain:base,transport:custom(window.ethereum)});
    const accounts = await wallet.requestAddresses();
    if (!accounts.length) throw Error('No account');
    account = accounts[0]; await checkWallet();
    status(`Cartera conectada en Base: ${account}`,`Wallet connected on Base: ${account}`);
    message(''); updateControls();
  } catch(e) { account = null; invalidate(); message(e.shortMessage ?? e.message); }
});
$('operation').addEventListener('submit',async e => {
  e.preventDefault(); if (busy) return; invalidate(); const version = revision; busy = true; updateControls();
  try {
    await checkWallet(); const paused = await verify();
    const kind = $('kind').value;
    if (kind === 'open' && paused) throw Error(tr('La apertura de tareas está pausada.','New task intake is paused.'));
    let call;
    if (kind === 'open') {
      const asset = $('asset').value, file = $('terms').files[0], resolver = $('resolver').value.trim();
      if (!file || !file.size || !validAddress(resolver) || same(resolver,account)) throw Error(tr('Selecciona términos y un árbitro distinto.','Select terms and a different resolver.'));
      const deadline = Math.floor(new Date($('deadline').value).getTime()/1000), hours = Number($('hours').value);
      if (!Number.isSafeInteger(deadline) || !Number.isSafeInteger(hours)) throw Error(tr('Revisa los plazos.','Check the deadlines.'));
      const now = (await reader.getBlock()).timestamp, termsHash = fileHash(await file.arrayBuffer());
      const amount = $('amount').value.trim(), value = amountUnits(amount,asset === 'usdc' ? 6 : 18);
      const quote = asset === 'usdc' ? await reader.readContract({address:config.sale,abi:saleAbi,functionName:'quote',args:[value]}) : undefined;
      call = opening({asset,amount,resolver,termsHash,deadline,workHours:hours,now,quote});
      const token = asset === 'usdc' ? config.usdc : config.ajop;
      const allowance = await reader.readContract({address:token,abi:tokenAbi,functionName:'allowance',args:[account,config.auction]});
      if (allowance < value) call = {address:token,abi:tokenAbi,functionName:'approve',args:[config.auction,value]};
    } else call = action(kind,{id:$('id').value.trim(),amount:$('amount').value.trim(),address:$('agent').value.trim(),hash:$('hash').value.trim()});
    const request = {address:config.auction,abi:auctionAbi,...call};
    await reader.simulateContract({...request,account});
    if (version !== revision || !account) throw Error(tr('Los datos cambiaron. Prepara de nuevo.','Inputs changed. Prepare again.'));
    const data = request.abi === auctionAbi ? calldata(request) : encodeFunctionData(request);
    prepared = {to:request.address,data,account,kind};
    const args = request.args.map(x => typeof x === 'bigint' ? x.toString() : x);
    $('details').textContent = JSON.stringify({network:'Base (8453)',from:account,to:request.address,method:request.functionName,arguments:args,
      ...(request.functionName === 'approve' ? {next:tr('Tras confirmar, vuelve a preparar para abrir la tarea.','After confirmation, prepare again to open the task.')} : {})},null,2);
    $('review').hidden = false; message(tr('Simulación correcta. Revisa los datos antes de solicitar la firma.','Simulation passed. Review details before requesting a signature.'));
  } catch(e) { clearReview(); message(e.shortMessage ?? e.message); }
  finally { busy = false; updateControls(); }
});
$('sign').addEventListener('click',async () => {
  if (!prepared || busy) return;
  const tx = prepared; clearReview(); busy = true; updateControls();
  try {
    await checkWallet(); const paused = await verify();
    if (tx.kind === 'open' && paused) throw Error(tr('La apertura de tareas está pausada.','New task intake is paused.'));
    if (!same(account,tx.account)) throw Error('Account changed');
    const hash = await wallet.sendTransaction({account,to:tx.to,data:tx.data,value:0n,chain:base});
    message(`${tr('Transacción enviada','Transaction sent')}: ${hash}`);
    const receipt = await reader.waitForTransactionReceipt({hash,timeout:120000});
    if (receipt.status !== 'success') throw Error(tr('La transacción falló.','Transaction reverted.'));
    message(`${tr('Confirmada','Confirmed')}: ${hash}`); await refresh();
  } catch(e) { message(e.shortMessage ?? e.message); }
  finally { busy = false; updateControls(); }
});
if (window.ethereum?.on) for (const event of ['accountsChanged','chainChanged','disconnect']) window.ethereum.on(event,() => {
  account = null; invalidate(); status('Cartera desconectada. Conéctala de nuevo.','Wallet disconnected. Reconnect to continue.');
});
showFields(); renderLanguage(); updateControls();
try {
  const response = await fetch('./auction-config.json',{cache:'no-store'});
  if (!response.ok) throw Error('Configuration unavailable');
  config = await response.json();
  if (!validConfig(config)) throw Error('Auction not enabled');
  reader = createPublicClient({chain:base,transport:http(config.rpcUrl,{timeout:15000})});
  const paused = await verify(); await refresh(); $('connect').disabled = false; $('load-bids').disabled = false;
  if (paused) status('Aperturas pausadas. Las tareas existentes siguen disponibles.','New intake is paused. Existing tasks remain available.');
  else status('Subasta verificada en Base. Conecta tu cartera para operar.','Auction verified on Base. Connect your wallet to operate.');
} catch {
  status('Subasta sin habilitar o sin verificación de despliegue. Las operaciones están desactivadas.','Auction disabled or deployment unverified. Operations are disabled.');
  localized('tasks','No hay una subasta habilitada en esta configuración.','No auction is enabled in this configuration.');
}
