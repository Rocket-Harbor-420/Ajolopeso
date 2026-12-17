import { pathToFileURL } from 'node:url';

// This credential only authorizes dispatch of previously registered webhooks.
export async function runWebhookDispatch({ origin, token, fetchImpl = fetch }) {
  let url;
  try { url = new URL(origin); } catch { throw Error('invalid_service_origin'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash || typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw Error('invalid_scheduler_configuration');
  }
  let response, body;
  try {
    response = await fetchImpl(new URL('/v1/automation/webhooks/dispatch', url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(180000),
      headers: { authorization: `Bearer ${token}` },
    });
    body = await response.json();
  } catch { throw Error('webhook_dispatch_unavailable'); }
  if (!response.ok || !body || !['claimed', 'delivered', 'failed'].every(
    key => Number.isSafeInteger(body[key]) && body[key] >= 0
  ) || body.claimed !== body.delivered + body.failed) throw Error('webhook_dispatch_failed');
  return { checkedAt: new Date().toISOString(), claimed: body.claimed, delivered: body.delivered, failed: body.failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runWebhookDispatch({ origin: process.env.AJOLPESO_SERVICE_ORIGIN,
      token: process.env.AJOLPESO_WEBHOOK_DISPATCH_TOKEN });
    console.log(JSON.stringify(result));
    if (result.failed) process.exitCode = 1;
  } catch {
    console.error('Webhook dispatch failed; inspect the authenticated operations status.');
    process.exitCode = 1;
  }
}
