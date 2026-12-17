import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { createPublicClient, createWalletClient, custom, defineChain } from 'viem';

// In-process Ganache only. Set GANACHE_MODULE to a local installation if needed.
const require = createRequire(import.meta.url);
const ganache = require(process.env.GANACHE_MODULE || 'ganache');
const provider = ganache.provider({ chain: { chainId: 31337 }, logging: { quiet: true }, wallet: { totalAccounts: 5 } });
const chain = defineChain({ id: 31337, name: 'Local fixture', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1'] } } });
const transport = custom(provider);
const client = createPublicClient({ chain, transport });
assert.equal(await client.getChainId(), 31337);
const [owner, development, treasury, buyer, partner] = await client.request({ method: 'eth_accounts' });
const wallet = account => createWalletClient({ account, chain, transport });
const source = readFileSync('src/proposals/AjopDistributionReserveProposal.sol', 'utf8');
const mock = `// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;
import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
contract FixtureUSD is ERC20 {
 constructor() ERC20('Fixture', 'TEST') {}
 function mint(address to, uint256 n) external { _mint(to, n); }
}`;
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source }, 'Fixture.sol': { content: mock } }, settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const compiled = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: 'Missing local import' }; }
} }));
assert.deepEqual((compiled.errors ?? []).filter(e => e.severity === 'error'), []);
const proposal = compiled.contracts['Proposal.sol'].AjopDistributionReserveProposal;
const stable = compiled.contracts['Fixture.sol'].FixtureUSD;
async function deploy(artifact, args = []) {
  const hash = await wallet(owner).deployContract({ abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`, args, gas: 8_000_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
  return receipt.contractAddress;
}
async function write(account, address, abi, functionName, args = [], value = 0n) {
  const hash = await wallet(account).writeContract({ address, abi, functionName, args, value, gas: 1_000_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
}
const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
const unit = 10n ** 18n, supply = 42_000_000_000_000n * unit;
const usd = await deploy(stable);
const token = await deploy(proposal, [supply, development, treasury, owner, usd, unit, 1000n]);
const simulate = (account, functionName, args = [], value = 0n) => client.simulateContract({ address: token, abi: proposal.abi, account, functionName, args, value });

await test('allocates 5% development, 5% reserve and 90% sale, initially paused', async () => {
  assert.equal(await read(token, proposal.abi, 'balanceOf', [development]), supply / 20n);
  assert.equal(await read(token, proposal.abi, 'reserveAllocation'), supply / 20n);
  assert.equal(await read(token, proposal.abi, 'saleAllocation'), supply * 9n / 10n);
  await assert.rejects(simulate(buyer, 'buyWithEth', [unit], 1000n));
});
await test('stablecoin and ETH purchases consume sale inventory only', async () => {
  await write(owner, token, proposal.abi, 'unpause');
  await write(owner, usd, stable.abi, 'mint', [buyer, 2n * unit]);
  await write(buyer, usd, stable.abi, 'approve', [token, 2n * unit]);
  await write(buyer, token, proposal.abi, 'buyWithStablecoin', [2n * unit, 2n * unit]);
  await write(buyer, token, proposal.abi, 'buyWithEth', [unit], 1000n);
  assert.equal(await read(usd, stable.abi, 'balanceOf', [treasury]), 2n * unit);
  assert.equal(await read(token, proposal.abi, 'sold'), 3n * unit);
  assert.equal(await read(token, proposal.abi, 'reserveReleased'), 0n);
});
await test('reserve release requires owner, reference and remaining allowance', async () => {
  const reference = '0x' + '1'.repeat(64), zero = '0x' + '0'.repeat(64);
  await assert.rejects(simulate(buyer, 'releaseReserve', [partner, unit, reference]));
  await assert.rejects(simulate(owner, 'releaseReserve', [partner, unit, zero]));
  await assert.rejects(simulate(owner, 'releaseReserve', [partner, supply, reference]));
  await assert.rejects(simulate(owner, 'releaseReserve', [partner, supply / 200n + 1n, reference]));
  await write(owner, token, proposal.abi, 'releaseReserve', [partner, unit, reference]);
  assert.equal(await read(token, proposal.abi, 'balanceOf', [partner]), unit);
  assert.equal(await read(token, proposal.abi, 'reserveReleased'), unit);
  assert.equal(await read(token, proposal.abi, 'recipientReleased', [partner]), unit);
  await assert.rejects(simulate(owner, 'releaseReserve', [partner, supply / 200n, reference]));
  assert.equal(await read(token, proposal.abi, 'sold'), 3n * unit);
  await assert.rejects(simulate(buyer, 'buyWithEth', [supply,], 1000n));
});
await provider.disconnect();
