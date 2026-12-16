import { fileURLToPath } from 'node:url';
import path from 'node:path';

export function serviceOrigin(value, local = false) {
  let url;
  try { url = new URL(value); } catch { throw new Error('invalid_service_origin'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && loopback && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('invalid_service_origin');
  }
  return url.origin;
}

export async function checkService({ origin, expectActive = false, local = false, fetchImpl = fetch }) {
  const base = serviceOrigin(origin, local);
  async function read(endpoint) {
    try {
      const response = await fetchImpl(base + endpoint, {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
        headers: { accept: 'application/json' },
      });
      let body = null;
      if (response.ok) { try { body = await response.json(); } catch { /* invalid response */ } }
      return { status: response.status, body };
    } catch { return { status: null, body: null }; }
  }
  const [live, ready] = await Promise.all([read('/healthz'), read('/readyz')]);
  const body = ready.body;
  const networks = Array.isArray(body?.networks) ? body.networks : [];
  const checks = {
    liveness: live.status === 200 && live.body?.ok === true,
    readiness: ready.status === 200 && body?.ok === true,
    database: body?.databaseHealthy === true,
    paymentControl: body?.paymentControlHealthy === true,
    mode: body?.paymentMode === 'production' && body?.productionPaymentsEnabled === true &&
      body?.paymentsPaused === !expectActive,
    productionNetworks: networks.length > 0 && networks.every(n => n.environment === 'production' &&
      Number.isSafeInteger(n.chainId) && n.chainId > 0 && n.rpcEndpointsConfigured > 0 &&
      n.rpcEndpointsHealthy === n.rpcEndpointsConfigured && n.productionTokenContractsVerified === true &&
      n.productionFinalitySupported === true),
  };
  return { timestamp: new Date().toISOString(), ok: Object.values(checks).every(Boolean),
    expected: expectActive ? 'active' : 'paused', http: { live: live.status, ready: ready.status }, checks };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const index = args.indexOf('--url');
    if (index < 0 || !args[index + 1] || args.filter(a => a === '--url').length !== 1 ||
        args.some((a, i) => i !== index + 1 && !['--url', '--local', '--expect-active'].includes(a))) {
      throw new Error('usage: --url https://service.example [--expect-active] [--local]');
    }
    const result = await checkService({ origin: args[index + 1], local: args.includes('--local'),
      expectActive: args.includes('--expect-active') });
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message === 'invalid_service_origin' ? error.message : 'usage: --url https://service.example [--expect-active] [--local]');
    process.exitCode = 2;
  }
}
