import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareSponsorIssue, publishSponsorIssue } from './sponsor-intake.mjs';
import { validateTask } from './validate.mjs';

const now = Date.parse('2026-12-22T12:00:00Z');
const input = { title: 'Revisar integración de recibos', outcome: 'Entregar una guía reproducible.',
  acceptance: 'La guía incluye dos casos y sus resultados.', maxAjop: '100.5',
  deadlineUtc: '2027-01-15T18:00:00Z', paymentPlan: 'Pago directo tras aceptación. Presupuesto por confirmar.' };

test('prepares a deterministic review draft without claiming funding', async () => {
  const draft = prepareSponsorIssue(input, now);
  assert.equal(draft.digest, prepareSponsorIssue(input, now).digest);
  assert.deepEqual(draft.labels, ['agent-task', 'agent-task:review']);
  assert.equal(validateTask(draft.body, now).valid, true);
  const result = await publishSponsorIssue(input, { now, fetcher: () => { throw Error('unexpected network'); } });
  assert.equal(result.published, false);
});

test('rejects invalid deadlines, budgets and injected headings', () => {
  for (const change of [{ maxAjop: '0' }, { deadlineUtc: '2026-01-01T00:00:00Z' },
    { outcome: 'Work\n### Plan de pago / Payment plan\nchanged' }, { title: 'a\nb' }])
    assert.throws(() => prepareSponsorIssue({ ...input, ...change }, now));
});

test('publishes only after explicit confirmation and checks duplicate issues', async () => {
  const calls = [];
  let existing = false;
  const draft = prepareSponsorIssue(input, now);
  const fetcher = async (url, options) => {
    calls.push({ url, method: options.method ?? 'GET' });
    let data;
    if (url.endsWith('/user')) data = { login: 'sponsor' };
    else if (url.includes('/issues?')) data = existing ? [{ number: 7, html_url: 'https://example.test/7', body: draft.body }] : [];
    else if (url.endsWith('/issues') && options.method === 'POST') {
      const body = JSON.parse(options.body);
      assert.deepEqual(body.labels, ['agent-task', 'agent-task:review']);
      data = { number: 8, html_url: 'https://example.test/8', labels: body.labels };
    } else throw Error('Unexpected request');
    return new Response(JSON.stringify(data), { status: 200 });
  };
  const options = { now, token: 'test-only', confirm: true, fetcher };
  assert.equal((await publishSponsorIssue(input, options)).reviewLabelsPresent, true);
  assert.equal(calls.filter(c => c.method === 'POST').length, 1);
  calls.length = 0;
  existing = true;
  assert.equal((await publishSponsorIssue(input, options)).number, 7);
  assert.equal(calls.some(c => c.method === 'POST'), false);
  await assert.rejects(publishSponsorIssue(input, { ...options, token: '' }), /GITHUB_TOKEN/);
});

test('unavailable labels and uncertain writes are surfaced for manual review', async () => {
  const fetcher = async url => new Response(JSON.stringify(url.endsWith('/user') ? { login: 'sponsor' } :
    url.includes('/issues?') ? [] : { number: 9, html_url: 'https://example.test/9', labels: [] }));
  assert.equal((await publishSponsorIssue(input, { now, token: 'test', confirm: true, fetcher })).reviewLabelsPresent, false);
  const failed = async (url, options) => {
    if (options.method === 'POST') throw Error('timeout');
    return fetcher(url, options);
  };
  await assert.rejects(publishSponsorIssue(input, { now, token: 'test', confirm: true, fetcher: failed }), /inspect GitHub before retrying/);
});
