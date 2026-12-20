import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import solc from 'solc';
import { encodeDeployData, encodeFunctionData, decodeFunctionResult, parseAbi, formatEther, serializeTransaction } from 'viem';

// Read-only Base simulation. Bridged USDT is explicitly opt-in, never issuer-native.
const from = process.argv.find(a => a.startsWith('--from='))?.slice(7);
if (!/^0x[0-9a-fA-F]{40}$/.test(from ?? '') || /^0x0{40}$/i.test(from) || !process.argv.includes('--accept-bridged-usdt'))
  throw Error('Pass --from=<public EVM address> and --accept-bridged-usdt for simulation only');
const urls = (process.env.AJOP_BASE_RPC_URLS || 'https://mainnet.base.org,https://base-rpc.publicnode.com').split(',');
const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const usdt = '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2';
const router = '0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24';
const oracle = '0x420000000000000000000000000000000000000F';
const files = ['src/governance/AjopGovernedDistribution.sol', 'src/governance/AjopLiquidityManager.sol'];
const sources = Object.fromEntries(files.map(p => [p, { content: readFileSync(resolve(p), 'utf8') }]));
const result = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources, settings: {
  optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: 'shanghai',
  outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
} }), { import: p => {
  const f = resolve('node_modules', p);
  return existsSync(f) ? { contents: readFileSync(f, 'utf8') } : { error: 'Missing ' + p };
} }));
const errors = (result.errors ?? []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const manager = result.contracts[files[1]].AjopLiquidityManager;
const sale = result.contracts[files[0]].AjopGovernedDistribution;
const allowed = new Set(['eth_chainId', 'eth_blockNumber', 'eth_gasPrice', 'eth_getTransactionCount', 'eth_getCode', 'eth_call', 'eth_estimateGas']);
async function rpc(url, method, params = []) {
  if (!allowed.has(method)) throw Error('Read-only RPC only');
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(25000) });
  const body = await response.json();
  if (!response.ok || body.error || body.result == null) throw Error(method + ': ' + JSON.stringify(body.error ?? response.status));
  return body.result;
}
const tokenAbi = parseAbi(['function decimals() view returns (uint8)']);
const identityAbi = parseAbi(['function l1Token() view returns (address)', 'function l2Bridge() view returns (address)', 'function factory() view returns (address)']);
const oracleAbi = parseAbi(['function getL1Fee(bytes) view returns (uint256)', 'function getOperatorFee(uint256) view returns (uint256)']);
const reports = [], failures = [];
for (const url of urls) {
  try {
    if (BigInt(await rpc(url, 'eth_chainId')) !== 8453n) throw Error('Expected Base mainnet');
    const [block, price, pendingNonce] = await Promise.all([rpc(url, 'eth_blockNumber'), rpc(url, 'eth_gasPrice'), rpc(url, 'eth_getTransactionCount', [from, 'pending'])]);
    const contracts = [];
    for (const [name, address] of [['USDC', usdc], ['USDT_BRIDGED', usdt], ['Router', router], ['GasPriceOracle', oracle]]) {
      const code = await rpc(url, 'eth_getCode', [address, 'latest']);
      if (code === '0x') throw Error('No code for ' + name);
      let decimals = null;
      if (name.startsWith('USD')) {
        const data = encodeFunctionData({ abi: tokenAbi, functionName: 'decimals' });
        decimals = decodeFunctionResult({ abi: tokenAbi, functionName: 'decimals', data: await rpc(url, 'eth_call', [{ to: address, data }, 'latest']) });
        if (decimals !== 6) throw Error('Unexpected decimals: ' + name);
      }
      contracts.push({ name, address, decimals, codeBytes: (code.length - 2) / 2 });
    }
    async function readAddress(to, functionName) {
      const data = encodeFunctionData({ abi: identityAbi, functionName });
      return decodeFunctionResult({ abi: identityAbi, functionName, data: await rpc(url, 'eth_call', [{ to, data }, 'latest']) });
    }
    const bridgedIdentity = { l1Token: await readAddress(usdt, 'l1Token'), l2Bridge: await readAddress(usdt, 'l2Bridge'), factory: await readAddress(router, 'factory') };
    if (bridgedIdentity.l1Token.toLowerCase() !== '0xdac17f958d2ee523a2206206994597c13d831ec7' ||
        bridgedIdentity.l2Bridge.toLowerCase() !== '0x4200000000000000000000000000000000000010' ||
        bridgedIdentity.factory.toLowerCase() !== '0x8909dc15e40173ff4699343b6eb8132c65e18ec6') throw Error('Unexpected bridge or factory identity');
    let total = 0n;
    const steps = [];
    for (const [name, artifact, args] of [
      ['manager', manager, [from, router, from, usdc, usdt, 1000n]],
      ['sale', sale, [from, from, from, '0x1111111111111111111111111111111111111111', usdc, usdt, 604800n]]
    ]) {
      const data = encodeDeployData({ abi: artifact.abi, bytecode: '0x' + artifact.evm.bytecode.object, args });
      const gas = BigInt(await rpc(url, 'eth_estimateGas', [{ from, data, value: '0x0' }]));
      const limit = (gas * 120n + 99n) / 100n;
      // Oracle requires an unsigned serialized transaction. Signature overhead is estimated by the oracle.
      const nonce = BigInt(pendingNonce) + BigInt(steps.length);
      if (nonce > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Nonce exceeds safe JS range');
      const tx = serializeTransaction({ type: 'eip1559', chainId: 8453, nonce: Number(nonce), gas: limit,
        maxFeePerGas: BigInt(price), maxPriorityFeePerGas: 0n, value: 0n, data });
      const call = encodeFunctionData({ abi: oracleAbi, functionName: 'getL1Fee', args: [tx] });
      const l1 = decodeFunctionResult({ abi: oracleAbi, functionName: 'getL1Fee', data: await rpc(url, 'eth_call', [{ to: oracle, data: call }, 'latest']) });
      const operatorCall = encodeFunctionData({ abi: oracleAbi, functionName: 'getOperatorFee', args: [limit] });
      const operatorFee = decodeFunctionResult({ abi: oracleAbi, functionName: 'getOperatorFee', data: await rpc(url, 'eth_call', [{ to: oracle, data: operatorCall }, 'latest']) });
      const l2 = limit * BigInt(price);
      total += l1 + l2 + operatorFee;
      steps.push({ name, gasEstimate: gas.toString(), gasLimit20pct: limit.toString(), l2Eth: formatEther(l2), l1DataFeeEth: formatEther(l1), operatorFeeEth: formatEther(operatorFee) });
    }
    reports.push({ rpc: url, block: BigInt(block).toString(), gasPriceWei: BigInt(price).toString(), contracts, bridgedIdentity, steps, totalIncludingOracleFeesEth: formatEther(total) });
  } catch (error) { failures.push({ rpc: url, error: String(error.message).slice(0, 300) }); }
}
if (!reports.length) throw Error('All RPCs failed: ' + JSON.stringify(failures));
console.log(JSON.stringify({ observedAt: new Date().toISOString(), mode: 'READ_ONLY_BRIDGED_USDT_SCENARIO', chainId: 8453,
  compiler: solc.version(), sourceSha256: Object.fromEntries(files.map(p => [p, createHash('sha256').update(sources[p].content).digest('hex')])),
  warning: 'Synthetic roles and receiver. USDT is bridged, not native Tether issuance. Estimate includes oracle L1 and operator fees at the gas limit. Excludes binding, liquidity, activation and later transactions. No signing or broadcast.',
  reports, failures }, null, 2));
