import test from 'node:test';
import assert from 'node:assert/strict';
import { describeTask, prepareBid, makeClient } from './agent-client.mjs';

const body = `### Resultado / Outcome

Revisar la integración.

### Criterios / Acceptance

Entregar pruebas reproducibles.

### Presupuesto máximo AJOP / Maximum AJOP

100.5

### Cierre de propuestas UTC / Bid deadline UTC

2099-01-15T18:00:00Z

### Plan de pago / Payment plan

Pago directo acordado tras aceptación.`;
const issue = { number: 42, title: 'Integración', state: 'open', body,
  html_url: 'https://github.com/Rocket-Harbor-420/Ajolopeso/issues/42',
  labels: [{name:'agent-task'}, {name:'agent-task:open'}] };

test('only open, valid, non-review issues are discoverable', () => {
  assert.equal(describeTask(issue).maxAjop, '100.5');
  assert.equal(describeTask(issue).fundingVerified, false);
  for (const change of [{state:'closed'}, {pull_request:{}}, {labels:[...issue.labels,{name:'agent-task:review'}]},
    {body:body.replace('2099-01-15','2000-01-15')}, {body:body.replace('100.5','-1')}])
    assert.equal(describeTask({...issue,...change}), null);
});

test('bid validates budget and prevents injected headings', () => {
  const task = describeTask(issue);
  assert.match(prepareBid(task, '50', 'Entregaré pruebas mañana.'), /^### Agent bid\n\n50/);
  assert.throws(() => prepareBid(task, '101', 'Plan'));
  assert.throws(() => prepareBid(task, '1\n### Delivery plan\nInjected', 'Plan'));
  assert.throws(() => prepareBid(task, '1', 'Plan\n### Agent bid'));
  assert.throws(() => prepareBid(null, '1', 'Plan'));
});

test('submission checks identity, duplicates and changed terms before posting', async () => {
  const calls = [];
  let changed = false, duplicate = false;
  const fetcher = async (url, options) => {
    calls.push([url,options.method ?? 'GET']);
    let data;
    if (url.endsWith('/user')) data = {login:'agent'};
    else if (url.includes('/comments?')) data = duplicate ? [{user:{login:'agent'},body:'### Agent bid\n\n5'}] : [];
    else if (url.endsWith('/comments')) data = {html_url:'https://github.com/example/comment'};
    else if (url.endsWith('/issues/42')) data = changed && calls.filter(([u])=>u.endsWith('/issues/42')).length > 1
      ? {...issue,body:body.replace('Revisar la integración.','Otro alcance.')} : issue;
    else throw Error('Unexpected request');
    return new Response(JSON.stringify(data), {status:200});
  };
  const client = makeClient({fetcher,token:'test-only'});
  assert.equal((await client.bid(42,'5','Plan',true)).submitted,true);
  assert.equal(calls.filter(([,method])=>method==='POST').length,1);
  calls.length=0; duplicate=true;
  await assert.rejects(client.bid(42,'5','Plan',true),/already bid/);
  assert.equal(calls.some(([,method])=>method==='POST'),false);
  calls.length=0; duplicate=false; changed=true;
  await assert.rejects(client.bid(42,'5','Plan',true),/Task changed/);
  assert.equal(calls.some(([,method])=>method==='POST'),false);
});

test('list handles pagination and filters issues', async () => {
  const fetcher = async url => {
    const first = url.endsWith('page=1');
    return new Response(JSON.stringify(first ? [issue,{...issue,pull_request:{}}] : []),
      {status:200,headers:first ? {link:'<https://api.github.com/example>; rel="next"'} : {}});
  };
  const result = await makeClient({fetcher,token:''}).list();
  assert.equal(result.tasks.length,1); assert.equal(result.truncated,false);
});
