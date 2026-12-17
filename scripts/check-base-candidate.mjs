import { pathToFileURL } from 'node:url';
import { EVM_PRODUCTION_NETWORKS } from '../sdk/evm-payment-networks.js';

function serviceOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('invalid_service_origin');
  }
  return url.origin;
}

const PUBLIC_RPCS = ['https://base.nodely.dev', 'https://base-rpc.publicnode.com'];
const TOKEN = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc;
const HASH = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x[0-9a-f]+$/i;

// Observes the deployed Base/USDC candidate. It never signs, writes or opens intake.
export async function checkBaseCandidate({ origin, expectActive = false, providers = PUBLIC_RPCS, fetchImpl = fetch }) {
  const base = serviceOrigin(origin);
  if (providers.length !== 2 || new Set(providers.map(p => new URL(p).origin)).size !== 2 ||
      providers.some(p => new URL(p).protocol !== 'https:')) throw new Error('invalid_providers');
  async function rpc(url, method, params) {
    const response = await fetchImpl(url, { method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    if (!response.ok) throw new Error('rpc_unavailable');
    const body = await response.json();
    if (body.error || !Object.hasOwn(body, 'result')) throw new Error('rpc_invalid');
    return body.result;
  }
  let live = null, ready = null;
  try {
    const read = async route => {
      const response = await fetchImpl(base + route, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) return null;
      return response.json();
    };
    [live, ready] = await Promise.all([read('/healthz'), read('/readyz')]);
  } catch { /* Unavailable services fail the checks below. */ }
  const checks = {
    liveness: live?.ok === true,
    readiness: ready?.ok === true && ready.service === 'ajolopeso-merchant-api',
    database: ready?.databaseHealthy === true && ready.orderSchemaReady === true,
    paymentControl: ready?.paymentControlHealthy === true,
    configuration: ready?.paymentMode === 'production' && ready.chainId === 8453 && ready.token === 'USDC' &&
      ready.secretsConfigured === true && ready.backupStorageConfigured === true && ready.confirmationPolicyConfigured === true,
    serviceRpc: Number.isSafeInteger(ready?.rpcChecks) && ready.rpcChecks >= 2 && ready.rpcEndpointsHealthy === ready.rpcChecks,
    intake: ready?.paymentsPaused === !expectActive && ready.paymentIntakeOpen === expectActive && live?.paymentIntakeOpen === expectActive,
  };
  let evidence = null;
  try {
    const heads = await Promise.all(providers.map(async p => {
      const [chain, block, code, decimals] = await Promise.all([
        rpc(p, 'eth_chainId', []), rpc(p, 'eth_getBlockByNumber', ['finalized', false]),
        rpc(p, 'eth_getCode', [TOKEN.address, 'finalized']),
        rpc(p, 'eth_call', [{ to: TOKEN.address, data: '0x313ce567' }, 'finalized']),
      ]);
      if (!QUANTITY.test(chain ?? '') || BigInt(chain) !== 8453n || !QUANTITY.test(block?.number ?? '') ||
          !/^0x[0-9a-f]+$/i.test(code ?? '') || /^0x0*$/i.test(code) ||
          !/^0x[0-9a-f]{64}$/i.test(decimals ?? '') || BigInt(decimals) !== BigInt(TOKEN.decimals)) throw new Error('invalid_chain_evidence');
      return BigInt(block.number);
    }));
    const height = heads[0] < heads[1] ? heads[0] : heads[1];
    const blocks = await Promise.all(providers.map(p => rpc(p, 'eth_getBlockByNumber', ['0x' + height.toString(16), false])));
    if (!HASH.test(blocks[0]?.hash ?? '') || blocks[0].hash.toLowerCase() !== blocks[1]?.hash?.toLowerCase()) throw new Error('chain_disagreement');
    evidence = { chainId: 8453, token: TOKEN.address, decimals: TOKEN.decimals, finalizedBlock: height.toString(),
      blockHash: blocks[0].hash.toLowerCase(), providers: providers.map(p => new URL(p).origin) };
  } catch { /* Never expose provider credentials or raw errors. */ }
  checks.independentChainEvidence = evidence !== null;
  return { checkedAt: new Date().toISOString(), origin: base, expected: expectActive ? 'active' : 'paused',
    ok: Object.values(checks).every(Boolean), checks, evidence, transactionsSent: false,
    limitation: 'Read-only observation. Does not verify operator recovery, live settlement or service-side configuration beyond reported fields.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await checkBaseCandidate({ origin: process.argv[2], expectActive: process.argv.includes('--expect-active') });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch { console.error('Usage: node scripts/check-base-candidate.mjs https://service.example [--expect-active]'); process.exitCode = 2; }
}
