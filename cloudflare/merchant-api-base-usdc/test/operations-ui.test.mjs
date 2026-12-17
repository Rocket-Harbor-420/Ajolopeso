import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { OPERATIONS_HTML } from '../src/operations.js';
import { handleRequest } from '../src/index.js';

test('operations console is non-cacheable and restricts connections to its own origin', async () => {
  const response = await handleRequest(new Request('https://example.test/operations'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.doesNotMatch(OPERATIONS_HTML, /localStorage|sessionStorage|document\.cookie|sendTransaction/);
});

test('operator connects in memory, explicitly provisions, and disconnect clears issued credentials', async () => {
  const elements = new Map(), calls = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id, { value: '', textContent: '', checked: false, hidden: false, disabled: false });
    return elements.get(id);
  }
  element('backups').replaceChildren = () => {};
  element('router-issues').replaceChildren = () => {};
  const fetch = async (path, options) => {
    calls.push({ path, options });
    const body = path.endsWith('payment-intake') ? { paused: true } : {
      merchant: { id: 'merchant-id', recipient: '0x' + '1'.repeat(40) }, apiKey: 'one-time-key',
    };
    return { ok: true, json: async () => body };
  };
  const script = OPERATIONS_HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, { document: { getElementById: element }, fetch, Error, encodeURIComponent });
  element('token').value = 'A'.repeat(43);
  await element('connect').onclick();
  assert.equal(element('token').value, '');
  assert.equal(element('intake').textContent, 'Recepción en pausa.');
  assert.equal(calls.length, 1);
  element('merchant-name').value = 'Pilot'; element('recipient').value = '0x' + '1'.repeat(40);
  await element('create-merchant').onclick();
  assert.equal(calls.length, 1, 'ownership confirmation is required');
  element('ownership').checked = true;
  await element('create-merchant').onclick();
  assert.equal(calls[1].path, '/v1/operations/merchants');
  assert.match(element('issued').textContent, /one-time-key/);
  element('disconnect').onclick();
  assert.equal(element('issued').textContent, '');
  assert.equal(element('controls').hidden, true);
});

test('router incident requires selected issue, evidence and explicit review before resolution', async () => {
  const elements=new Map(), calls=[];
  function element(id) {
    if (!elements.has(id)) elements.set(id,{value:'',checked:false,disabled:false,textContent:'',children:[],
      replaceChildren(){this.children=[];},append(child){this.children.push(child);} });
    return elements.get(id);
  }
  const document={getElementById:element,createElement:tag=>({tag,textContent:'',children:[],append(child){this.children.push(child);}})};
  const fetch=async (path,options)=>{
    calls.push({path,options});
    const body=path.endsWith('/payment-intake') ? {paused:true} : path.endsWith('/resolve') ? {state:'resolved'} :
      {configured:true,ready:false,cursor:{checked_at:'now'},issues:[{transaction_hash:'0x'+'1'.repeat(64),log_index:'2',reason:'unknown_invoice'}]};
    return {ok:true,json:async()=>body};
  };
  runInNewContext(OPERATIONS_HTML.match(/<script>([\s\S]*?)<\/script>/)[1],{document,fetch,Error,encodeURIComponent});
  element('token').value='A'.repeat(43); await element('connect').onclick();
  await element('router-status').onclick();
  const button=element('router-issues').children[0].children[0]; button.onclick();
  await element('resolve-issue').onclick(); assert.equal(calls.length,2);
  element('issue-evidence').value='review/incident-123'; element('issue-evidence').oninput();
  assert.equal(element('resolve-issue').disabled,true);
  element('issue-confirm').checked=true; element('issue-confirm').onchange();
  assert.equal(element('resolve-issue').disabled,false); await element('resolve-issue').onclick();
  assert.equal(calls[2].path,'/v1/operations/router-reconciliation/resolve');
  assert.equal(JSON.parse(calls[2].options.body).evidenceRef,'review/incident-123');
  assert.equal(calls[3].path,'/v1/operations/router-reconciliation');
  assert.equal(element('resolve-issue').disabled,true);
});

test('backup console follows the cursor and clears it on disconnect', async () => {
  const elements=new Map(), calls=[];
  function element(id) {
    if (!elements.has(id)) elements.set(id,{value:'',hidden:false,children:[],
      replaceChildren(){this.children=[];},append(child){this.children.push(child);} });
    return elements.get(id);
  }
  const document={getElementById:element,createElement:tag=>({tag,textContent:'',children:[],append(child){this.children.push(child);}})};
  const fetch=async path=>{
    calls.push(path);
    const body=path.endsWith('payment-intake') ? {paused:true} : path.includes('?cursor=') ?
      {backups:[{objectKey:'second'}],truncated:false,cursor:null} : {backups:[{objectKey:'first'}],truncated:true,cursor:'next+/='};
    return {ok:true,json:async()=>body};
  };
  runInNewContext(OPERATIONS_HTML.match(/<script>([\s\S]*?)<\/script>/)[1],{document,fetch,Error,encodeURIComponent});
  element('token').value='A'.repeat(43); await element('connect').onclick();
  await element('list').onclick(); assert.equal(element('more-backups').hidden,false);
  await element('more-backups').onclick();
  assert.equal(calls[2],'/v1/operations/backups?cursor=next%2B%2F%3D');
  assert.equal(element('backups').children.length,2); assert.equal(element('more-backups').hidden,true);
  element('disconnect').onclick(); assert.equal(element('backups').children.length,0);
});
