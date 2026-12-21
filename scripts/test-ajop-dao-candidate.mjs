import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { encodeDeployData, encodeFunctionData, decodeFunctionResult } from 'viem';
import { compileDaoCandidate } from './compile-ajop-dao-candidate.mjs';

// This configuration always uses the in-process network, never a public RPC.
const require = createRequire(import.meta.url);
process.env.HARDHAT_CONFIG = fileURLToPath(new URL('../test/fixtures/hardhat.config.cjs', import.meta.url));
process.env.HARDHAT_NETWORK = 'hardhat';
const hre = require(process.env.AJOP_HARDHAT_PATH || 'hardhat');
assert.equal(hre.network.name, 'hardhat');
const { contracts } = compileDaoCandidate({ includeTestToken: true });
const rpc = (method, params = []) => hre.network.provider.send(method, params);
const sameAddress = (a, b) => assert.equal(a.toLowerCase(), b.toLowerCase());
const usdcAddress = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const hex = n => '0x' + BigInt(n).toString(16);
const data = (name, functionName, args = []) => encodeFunctionData({ abi: contracts[name].abi, functionName, args });
async function send(from, to, input) {
  const hash = await rpc('eth_sendTransaction', [{ from, ...(to ? { to } : {}), data: input, gas: hex(50_000_000) }]);
  const receipt = await rpc('eth_getTransactionReceipt', [hash]);
  assert.equal(receipt.status, '0x1', `transaction failed: ${hash}`);
  return receipt;
}
async function read(name, address, functionName, args = []) {
  const result = await rpc('eth_call', [{ to: address, data: data(name, functionName, args) }, 'latest']);
  return decodeFunctionResult({ abi: contracts[name].abi, functionName, data: result });
}
async function call(name, address, from, functionName, args = []) {
  return send(from, address, data(name, functionName, args));
}
async function rejects(name, address, from, functionName, args = []) {
  await assert.rejects(rpc('eth_call', [{ from, to: address, data: data(name, functionName, args) }, 'latest']));
}
async function advance(seconds) {
  await rpc('evm_increaseTime', [seconds]);
  await rpc('evm_mine');
}

{
  const [operator, buyer, beneficiary, team, lp] = await rpc('eth_accounts');
  await rpc('hardhat_setCode', [usdcAddress, '0x' + contracts.MockDaoUsdc.evm.deployedBytecode.object]);
  const coordinatorName = 'AjopDaoPurchaseLaunchCoordinator';
  const deployment = encodeDeployData({ abi: contracts[coordinatorName].abi,
    bytecode: '0x' + contracts[coordinatorName].evm.bytecode.object, args: [operator] });
  const coordinator = (await send(operator, null, deployment)).contractAddress;
  assert.equal(await read(coordinatorName, coordinator, 'token'), '0x0000000000000000000000000000000000000000');
  const config = { operatorRecipient: operator, teamBeneficiary: team, lpRecipient: lp, saleOwner: operator,
    votingSeconds: 7n * 86400n, executionDelaySeconds: 2n * 86400n, quorumBps: 100 };
  await rejects(coordinatorName, coordinator, buyer, 'launch', [config]);
  const launch = await call(coordinatorName, coordinator, operator, 'launch', [config]);
  await rejects(coordinatorName, coordinator, operator, 'launch', [config]);
  const token = await read(coordinatorName, coordinator, 'token');
  const sale = await read(coordinatorName, coordinator, 'sale');
  const budget = await read(coordinatorName, coordinator, 'budget');
  const proceeds = await read(coordinatorName, coordinator, 'proceeds');
  const liquidity = await read(coordinatorName, coordinator, 'liquidity');
  const T = 'AjolopesoProgressive', S = 'BaseUsdcAjopDaoPurchaseSale';
  const B = 'AjopDaoPurchaseBudgetVault', P = 'AjopDaoPurchaseProceedsVault', U = 'MockDaoUsdc';
  const L = 'AjopLiquidityManager';
  assert.equal(await read(S, sale, 'paused'), true);
  await call(U, usdcAddress, buyer, 'mint', [buyer, 400_000_000n]);
  await call(U, usdcAddress, buyer, 'approve', [sale, 400_000_000n]);
  await rejects(S, sale, buyer, 'buy', [400_000_000n, 0n, 2n ** 256n - 1n]);
  await call(S, sale, operator, 'unpause');
  await call(S, sale, buyer, 'buy', [400_000_000n, 40_000n * 10n ** 18n, 2n ** 256n - 1n]);
  assert.equal(await read(T, token, 'balanceOf', [buyer]), 40_000n * 10n ** 18n);
  assert.equal(await read(P, proceeds, 'locked'), 200_000_000n);
  assert.equal(await read(U, usdcAddress, 'balanceOf', [budget]), 100_000_000n);
  assert.equal(await read(L, liquidity, 'pendingUsdc'), 100_000_000n);
  await rejects(S, sale, buyer, 'buyForDao', [beneficiary, 10_000_000n]);
  await rejects(P, proceeds, buyer, 'allocateDao', [10_000_000n]);

  const description = '0x' + '11'.repeat(32);
  await call(B, budget, operator, 'propose', [beneficiary, 10_000_000n, description]);
  const id = 1n;
  assert.equal(await read(B, budget, 'requiredLock', [10_000_000n]), 4_000n * 10n ** 18n);
  await rejects(B, budget, operator, 'execute', [id]);
  await rejects(B, budget, operator, 'castVote', [id, true]);
  await call(T, token, operator, 'approve', [budget, 4_000n * 10n ** 18n]);
  await call(B, budget, operator, 'lock', [id, 4_000n * 10n ** 18n]);
  await rejects(B, budget, operator, 'lock', [id, 1n]);
  await call(B, budget, operator, 'castVote', [id, true]);
  await rejects(B, budget, operator, 'castVote', [id, true]);
  await advance(9 * 86400 + 2);
  await call(S, sale, operator, 'pause');
  await rejects(B, budget, operator, 'execute', [id]);
  await call(S, sale, operator, 'unpause');
  await call(B, budget, buyer, 'execute', [id]);
  assert.equal(await read(T, token, 'balanceOf', [beneficiary]), 1_000n * 10n ** 18n);
  assert.equal(await read(P, proceeds, 'locked'), 210_000_000n);
  assert.equal(await read(U, usdcAddress, 'balanceOf', [proceeds]), 210_000_000n);
  assert.equal(await read(U, usdcAddress, 'balanceOf', [budget]), 90_000_000n);
  assert.equal(await read(L, liquidity, 'pendingUsdc'), 100_000_000n);
  assert.equal(await read(S, sale, 'totalUsdcReceived'), 410_000_000n);
  await rejects(B, budget, operator, 'execute', [id]);
  await rejects(B, budget, operator, 'unlock', [id]);
  await advance(356 * 86400);
  await call(B, budget, operator, 'unlock', [id]);
  assert.equal(await read(T, token, 'balanceOf', [budget]), 0n);
  sameAddress(await read(T, token, 'sale'), sale);
  console.log(`DAO candidate local Cancun EVM flow passed. Launch gas: ${BigInt(launch.gasUsed)}. No public network or real funds used.`);
}
