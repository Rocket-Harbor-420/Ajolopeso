import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import solc from 'solc';
import { encodeDeployData, encodeFunctionData, decodeFunctionResult, getContractAddress, getAddress, parseAbi, serializeTransaction } from 'viem';

// Produces a review package on stdout. It has no signing or broadcast capability.
const configPath = process.argv.find(a => a.startsWith('--config='))?.slice(9);
if (!configPath) throw Error('Pass --config=<approved public configuration JSON>');
const c = JSON.parse(readFileSync(configPath, 'utf8'));
if (c.chainId !== 8453 || c.acceptBridgedUsdt !== true) throw Error('Base mainnet and explicit bridged USDT acceptance required');
function address(key) {
  const value = c[key];
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value) || /^0x0{40}$/i.test(value))
    throw Error('Invalid or missing public address: ' + key);
  return getAddress(value.toLowerCase());
}
function integer(key, allowZero = false) {
  const value = c[key];
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) throw Error('Invalid integer: ' + key);
  const n = BigInt(value);
  if (!allowZero && n === 0n) throw Error('Expected positive value: ' + key);
  return n;
}
const deployer = address('deployer'), operator = address('operator'), saleOwner = address('saleOwner');
const managerOwner = address('managerOwner'), treasury = address('treasury'), lpRecipient = address('lpRecipient');
const votingPeriod = integer('votingPeriodSeconds'), maxStable = integer('maxStablePerCallUsd');
const maxFee = integer('maxFeePerGasWei'), priorityFee = integer('maxPriorityFeePerGasWei', true);
const budget = integer('creationGasBudgetWei');
if (votingPeriod >= 365n * 86400n || maxStable > 1000000000000n || priorityFee > maxFee)
  throw Error('Invalid voting period, liquidity limit or fee caps');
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
  const file = resolve('node_modules', p);
  return existsSync(file) ? { contents: readFileSync(file, 'utf8') } : { error: 'Missing ' + p };
} }));
const errors = (result.errors ?? []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const sale = result.contracts[files[0]].AjopGovernedDistribution;
const manager = result.contracts[files[1]].AjopLiquidityManager;
const url = process.env.AJOP_BASE_RPC_URL || 'https://mainnet.base.org';
const allowed = new Set(['eth_chainId', 'eth_getCode', 'eth_getTransactionCount', 'eth_getBlockByNumber', 'eth_estimateGas', 'eth_call']);
async function rpc(method, params = []) {
  if (!allowed.has(method)) throw Error('Only read-only RPC methods are allowed');
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(25000) });
  const body = await response.json();
  if (!response.ok || body.error || body.result == null) throw Error(method + ': ' + JSON.stringify(body.error ?? response.status));
  return body.result;
}
const hex = n => '0x' + n.toString(16);
if (BigInt(await rpc('eth_chainId')) !== 8453n) throw Error('Wrong chain');
for (const a of [usdc, usdt, router, oracle]) if (await rpc('eth_getCode', [a, 'latest']) === '0x') throw Error('Missing dependency code: ' + a);
const oracleAbi = parseAbi(['function getL1Fee(bytes) view returns (uint256)', 'function getOperatorFee(uint256) view returns (uint256)']);
const identityAbi = parseAbi(['function l1Token() view returns (address)', 'function l2Bridge() view returns (address)', 'function factory() view returns (address)']);
async function readAddress(to, functionName) {
  const data = encodeFunctionData({ abi: identityAbi, functionName });
  return decodeFunctionResult({ abi: identityAbi, functionName, data: await rpc('eth_call', [{ to, data }, 'latest']) });
}
if ((await readAddress(usdt, 'l1Token')).toLowerCase() !== '0xdac17f958d2ee523a2206206994597c13d831ec7' ||
    (await readAddress(usdt, 'l2Bridge')).toLowerCase() !== '0x4200000000000000000000000000000000000010' ||
    (await readAddress(router, 'factory')).toLowerCase() !== '0x8909dc15e40173ff4699343b6eb8132c65e18ec6')
  throw Error('Unexpected bridge or factory identity');
async function oracleFee(functionName, args) {
  const data = encodeFunctionData({ abi: oracleAbi, functionName, args });
  return decodeFunctionResult({ abi: oracleAbi, functionName, data: await rpc('eth_call', [{ to: oracle, data }, 'latest']) });
}
const nonce = BigInt(await rpc('eth_getTransactionCount', [deployer, 'pending']));
const managerAddress = getContractAddress({ from: deployer, nonce });
const saleAddress = getContractAddress({ from: deployer, nonce: nonce + 1n });
if (treasury.toLowerCase() === managerAddress.toLowerCase() || treasury.toLowerCase() === saleAddress.toLowerCase())
  throw Error('Treasury conflicts with a predicted contract');
const block = await rpc('eth_getBlockByNumber', ['latest', false]);
if (!block.baseFeePerGas || maxFee < BigInt(block.baseFeePerGas) + priorityFee) throw Error('Fee cap below current base fee plus priority');
const managerData = encodeDeployData({ abi: manager.abi, bytecode: '0x' + manager.evm.bytecode.object,
  args: [managerOwner, router, lpRecipient, usdc, usdt, maxStable] });
const saleData = encodeDeployData({ abi: sale.abi, bytecode: '0x' + sale.evm.bytecode.object,
  args: [operator, saleOwner, treasury, managerAddress, usdc, usdt, votingPeriod] });
// A provider may ignore a future nonce for contract creation. Use a different nonzero
// receiver only for the sale gas simulation, avoiding a collision with its simulated address.
const saleSimulation = encodeDeployData({ abi: sale.abi, bytecode: '0x' + sale.evm.bytecode.object,
  args: [operator, saleOwner, treasury, '0x1111111111111111111111111111111111111111', usdc, usdt, votingPeriod] });
const transactions = [];
let maximumCost = 0n;
for (const [name, data, estimateData, n] of [
  ['createManager', managerData, managerData, nonce], ['createSale', saleData, saleSimulation, nonce + 1n]
]) {
  const estimate = BigInt(await rpc('eth_estimateGas', [{ from: deployer, data: estimateData, value: '0x0' }]));
  const gas = (estimate * 120n + 99n) / 100n;
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Nonce exceeds safe JS range');
  const serialized = serializeTransaction({ type: 'eip1559', chainId: 8453, nonce: Number(n), gas,
    maxFeePerGas: maxFee, maxPriorityFeePerGas: priorityFee, value: 0n, data });
  const l1Fee = await oracleFee('getL1Fee', [serialized]);
  const operatorFee = await oracleFee('getOperatorFee', [gas]);
  maximumCost += gas * maxFee + l1Fee + operatorFee;
  transactions.push({ name, estimatedGas: estimate.toString(), transaction: {
    type: '0x2', chainId: '0x2105', from: deployer, nonce: hex(n), gas: hex(gas), maxFeePerGas: hex(maxFee),
    maxPriorityFeePerGas: hex(priorityFee), value: '0x0', data
  }, estimatedL1FeeWei: l1Fee.toString(), estimatedOperatorFeeWei: operatorFee.toString() });
}
if (maximumCost > budget) throw Error('Estimated creation cost at fee caps exceeds supplied budget');
if (BigInt(await rpc('eth_getTransactionCount', [deployer, 'pending'])) !== nonce) throw Error('Nonce changed; regenerate');
console.log(JSON.stringify({
  mode: 'UNSIGNED_REVIEW_ONLY', generatedAt: new Date().toISOString(), chainId: 8453,
  compiler: solc.version(), block: BigInt(block.number).toString(),
  sourceSha256: Object.fromEntries(files.map(p => [p, createHash('sha256').update(sources[p].content).digest('hex')])),
  predicted: { manager: managerAddress, sale: saleAddress }, estimatedCreationCostAtFeeCapsWei: maximumCost.toString(),
  providedCreationBudgetWei: budget.toString(), transactions,
  followUp: { action: 'After both creations confirm, verify bytecode and roles, then bindSale through managerOwner.',
    to: managerAddress, from: managerOwner,
    data: encodeFunctionData({ abi: manager.abi, functionName: 'bindSale', args: [saleAddress] }) },
  warnings: ['USDT is bridged from Ethereum, not native Tether issuance.',
    'L1 and operator fees are oracle estimates and can change; they are not capped by maxFeePerGas.',
    'Sale gas uses a substitute liquidity receiver for simulation. Re-estimate before signing.',
    'Binding, liquidity, activation and subsequent transactions are excluded from this budget.',
    'Predicted addresses depend on the deployer nonce. Verify them after confirmation. No transaction was signed or sent.']
}, null, 2));
