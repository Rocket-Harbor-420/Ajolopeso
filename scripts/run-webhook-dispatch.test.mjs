import test from 'node:test';
import assert from 'node:assert/strict';
import { runWebhookDispatch } from './run-webhook-dispatch.mjs';

const origin = 'https://merchant.example.org';
const token = 'a'.repeat(43);
test('dispatches only to the scoped endpoint and returns bounded counters', async () => {
  const result = await runWebhookDispatch({ origin, token, fetchImpl: async (url, options) => {
    assert.equal(String(url), origin + '/v1/automation/webhooks/dispatch');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.authorization, 'Bearer ' + token);
    return Response.json({ claimed: 2, delivered: 1, failed: 1, secret: 'discard' });
  } });
  assert.deepEqual(Object.keys(result).sort(), ['checkedAt', 'claimed', 'delivered', 'failed']);
  assert.equal(result.failed, 1);
});
test('rejects unsafe origins and credentials before making requests', async () => {
  const fetchImpl = () => { throw Error('must not be called'); };
  for (const bad of ['http://merchant.example.org', 'https://u:p@merchant.example.org',
    origin + '/path', origin + '?token=x', 'not a url']) {
    await assert.rejects(runWebhookDispatch({ origin: bad, token, fetchImpl }), /invalid_/);
  }
  await assert.rejects(runWebhookDispatch({ origin, token: 'short', fetchImpl }), /invalid_/);
});
test('rejects inconsistent results and redacts transport errors', async () => {
  await assert.rejects(runWebhookDispatch({ origin, token, fetchImpl: async () =>
    Response.json({ claimed: 2, delivered: 2, failed: 1 }) }), /webhook_dispatch_failed/);
  await assert.rejects(runWebhookDispatch({ origin, token, fetchImpl: async () => {
    throw Error('sensitive');
  } }), /^Error: webhook_dispatch_unavailable$/);
});
