import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import solc from 'solc';
import { encodeDeployData, encodeFunctionData, decodeFunctionResult, parseAbi, formatEther } from 'viem';

// Read-only Ethereum mainnet simulation. This script never signs or broadcasts.
const from = process.argv.find(a => a.startsWith('--from='))?.slice(7);
if (!/^0x[0-9a-fA-F]{40}$/.test(from ?? '') || /^0x0{40}$/i.test(from))
  throw Error('Pass --from=<public EVM address> for simulation');
const rpcUrls = (process.env.AJOP_ETH_RPC_URLS ||
  'https://ethereum-rpc.publicnode.com,https://cloudflare-eth.com').split(',');
const usdc = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const usdt = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
const router = '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D';
const dummyLiquidityReceiver = '0x1111111111111111111111111111111111111111';
const files = ['src/governance/AjopGovernedDistribution.sol', 'src/governance/AjopLiquidityManager.sol'];
const sources = Object.fromEntries(files.map(p => [p, { content: readFileSync(resolve(p), 'utf8') }]));
const input = { language: 'Solidity', sources, settings: {
  optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: 'shanghai',
  outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
} };
const result = JSON.parse(solc.compile(JSON.stringify(input), { import: p => {
  const f = resolve('node_modules', p);
  return existsSync(f) ? { contents: readFileSync(f, 'utf8') } : { error: 'Missing ' + p };
} }));
const errors = (result.errors ?? []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const manager = result.contracts[files[1]].AjopLiquidityManager;
const sale = result.contracts[files[0]].AjopGovernedDistribution;
async function rpc(url, method, params = []) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(25000) });
  const body = await response.json();
  if (!response.ok || body.error || body.result == null) throw Error(method + ': ' + JSON.stringify(body.error ?? response.status));
  return body.result;
}
const tokenAbi = parseAbi(['function decimals() view returns (uint8)', 'function symbol() view returns (string)']);
const reports = [];
for (const url of rpcUrls) {
  if (BigInt(await rpc(url, 'eth_chainId')) !== 1n) throw Error('Expected Ethereum mainnet');
  const [block, gasPrice, nonce] = await Promise.all([
    rpc(url, 'eth_blockNumber'), rpc(url, 'eth_gasPrice'), rpc(url, 'eth_getTransactionCount', [from, 'pending'])
  ]);
  const contracts = [];
  for (const [name, address] of [['USDC', usdc], ['USDT', usdt], ['Router', router]]) {
    const code = await rpc(url, 'eth_getCode', [address, 'latest']);
    if (code === '0x') throw Error(name + ' has no deployed code');
    let decimals = null;
    if (name !== 'Router') {
      const data = encodeFunctionData({ abi: tokenAbi, functionName: 'decimals' });
      decimals = decodeFunctionResult({ abi: tokenAbi, functionName: 'decimals',
        data: await rpc(url, 'eth_call', [{ to: address, data }, 'latest']) });
      if (decimals !== 6) throw Error('Unexpected decimals for ' + name);
    }
    contracts.push({ name, address, decimals, codeBytes: (code.length - 2) / 2 });
  }
  const creation = [
    ['manager', manager, [from, router, from, usdc, usdt, 1000n]],
    ['sale', sale, [from, from, from, dummyLiquidityReceiver, usdc, usdt, 604800n]]
  ];
  let total = 0n;
  const steps = [];
  for (const [name, artifact, args] of creation) {
    const data = encodeDeployData({ abi: artifact.abi, bytecode: '0x' + artifact.evm.bytecode.object, args });
    const gas = BigInt(await rpc(url, 'eth_estimateGas', [{ from, data, value: '0x0' }]));
    const limit = (gas * 120n + 99n) / 100n;
    const cost = limit * BigInt(gasPrice);
    total += cost;
    steps.push({ name, gasEstimate: gas.toString(), gasLimit20pct: limit.toString(), costAtObservedGasPriceEth: formatEther(cost) });
  }
  reports.push({ rpc: url, block: BigInt(block).toString(), pendingNonce: BigInt(nonce).toString(),
    gasPriceWei: BigInt(gasPrice).toString(), contracts, steps, totalAtObservedGasPriceEth: formatEther(total) });
}
console.log(JSON.stringify({ observedAt: new Date().toISOString(), mode: 'READ_ONLY_SIMULATION_NOT_APPROVED',
  warning: 'Synthetic roles, liquidity receiver, voting period and per-call limit. Excludes binding, funding, seeding and activation. Gas price can change. No transaction signed or broadcast.',
  chainId: 1, compiler: solc.version(), settings: input.settings.optimizer, viaIR: true, evmVersion: 'shanghai',
  sourceSha256: Object.fromEntries(files.map(p => [p, createHash('sha256').update(sources[p].content).digest('hex')])),
  reports }, null, 2));
