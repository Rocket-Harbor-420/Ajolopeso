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

export async function checkService({ origin, profile = 'node', expectActive = false, local = false, fetchImpl = fetch }) {
  if (!['node', 'sites'].includes(profile)) throw new Error('invalid_monitor_profile');
  const base = serviceOrigin(origin, local);
  async function read(endpoint) {
    try {
      const response = await fetchImpl(base + endpoint, {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
        headers: { accept: 'application/json' },
      });
      let body = null;
      // Read structured readiness failures as well as successes. Never print
      // raw response bodies or provider error messages.
      try { body = await response.json(); } catch { /* invalid response */ }
      // A challenge page is an access failure. It cannot establish service health.
      const access = response.headers?.get('cf-mitigated')?.toLowerCase() === 'challenge'
        ? 'edge_challenge' : response.status === 401 || response.status === 403
          ? 'access_denied' : 'response_received';
      return { status: response.status, body, access };
    } catch { return { status: null, body: null, access: 'transport_error' }; }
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
  if (profile === 'sites') {
    // The Sites worker exposes a different readiness schema. Its rpcHealth
    // checks chain ID, USDC code and decimals, and the finalized block.
    checks.mode = body?.service === 'ajolopeso-merchant-api' && body?.paymentMode === 'production' &&
      body?.paymentsPaused === !expectActive && body?.paymentIntakeOpen === expectActive;
    checks.productionNetworks = body?.chainId === 8453 && body?.token === 'USDC' &&
      body?.rpcChecks === 2 && body?.rpcEndpointsHealthy === 2 &&
      Array.isArray(body?.rpcDiagnostics) && body.rpcDiagnostics.length === 2 &&
      body.rpcDiagnostics.every(d => d?.healthy === true && d.failures && Object.keys(d.failures).length === 0);
    checks.configuration = body?.orderSchemaReady === true && body?.pilotSchemaReady === true &&
      body?.recipientProofSchemaReady === true && body?.secretsConfigured === true &&
      body?.backupStorageConfigured === true && body?.confirmationPolicyConfigured === true;
    // Read-only unauthenticated probes. Do not inspect or log response bodies
    // from protected routes, even if an unexpected response is returned.
    const protectedRoutes = ['/v1/merchant/accounting', '/v1/merchant/orders/export.json',
      '/v1/operations/backups'];
    const authStatuses = await Promise.all(protectedRoutes.map(async endpoint => {
      try {
        const response = await fetchImpl(base + endpoint, {
          method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
          headers: { accept: 'application/json' }, credentials: 'omit',
        });
        await response.body?.cancel();
        return response.status;
      } catch { return null; }
    }));
    checks.protectedRoutesRequireAuth = authStatuses.every(status => status === 401);
    checks.authProbeAvailable = authStatuses.every(status => status !== null);
    // Fetch only a static checkout shell with a synthetic ID. No order
    // credentials, wallet connection, transaction or write is involved.
    const checkoutAndSpec = await Promise.all([
      (async () => {
        try {
          const response = await fetchImpl(base + '/pay/123e4567-e89b-42d3-a456-426614174000', {
            method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit',
            signal: AbortSignal.timeout(15000), headers: { accept: 'text/html' },
          });
          if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return false;
          const html = await response.text();
          return ['id="payment-state"', 'id="refresh-status"', 'id="refund-explorer"',
            'id="pay"', 'id="verify"'].every(marker => html.includes(marker));
        } catch { return false; }
      })(),
      (async () => {
        try {
          const response = await fetchImpl(base + '/openapi.json', {
            method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit',
            signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' },
          });
          if (response.status !== 200) return false;
          const spec = await response.json();
          const orderRead = spec?.paths?.['/v1/public/orders/{orderId}']?.get;
          return spec?.openapi === '3.1.0' && Array.isArray(orderRead?.security) &&
            orderRead.security.some(entry => Array.isArray(entry?.CustomerBearer));
        } catch { return false; }
      })(),
    ]);
    checks.checkoutShell = checkoutAndSpec[0];
    checks.publicOrderContract = checkoutAndSpec[1];
  }
  const safeFailure = /^(http_[0-9]{3}|timeout|request_failed|invalid_rpc_response|unexpected_result|shared_probe_unavailable|probe_in_progress|invalid_result)$/;
  const rpcFailures = profile === 'sites' && Array.isArray(body?.rpcDiagnostics)
    ? body.rpcDiagnostics.slice(0, 2).map(d => Object.values(d?.failures ?? {})
      .filter(v => typeof v === 'string' && safeFailure.test(v)).slice(0, 12))
    : undefined;
  return { timestamp: new Date().toISOString(), ok: Object.values(checks).every(Boolean),
    profile, expected: expectActive ? 'active' : 'paused', http: { live: live.status, ready: ready.status },
    access: { live: live.access, ready: ready.access },
    checks, ...(rpcFailures === undefined ? {} : { rpcFailures }) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const index = args.indexOf('--url');
    const profileIndex = args.indexOf('--profile');
    if (index < 0 || !args[index + 1] || args.filter(a => a === '--url').length !== 1 ||
        args.filter(a => a === '--profile').length > 1 || (profileIndex >= 0 && !['node', 'sites'].includes(args[profileIndex + 1])) ||
        args.some((a, i) => i !== index + 1 && !(profileIndex >= 0 && i === profileIndex + 1) && !['--url', '--profile', '--local', '--expect-active'].includes(a))) {
      throw new Error('usage: --url https://service.example [--profile node|sites] [--expect-active] [--local]');
    }
    const result = await checkService({ origin: args[index + 1], local: args.includes('--local'),
      profile: profileIndex >= 0 ? args[profileIndex + 1] : 'node',
      expectActive: args.includes('--expect-active') });
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message === 'invalid_service_origin' ? error.message : 'usage: --url https://service.example [--profile node|sites] [--expect-active] [--local]');
    process.exitCode = 2;
  }
}
