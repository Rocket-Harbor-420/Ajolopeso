import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';

// Local Ganache only. No private keys or production RPCs are accepted.
const url = 'http://127.0.0.1:18547';
const chain = defineChain({ id: 31337, name: 'Local distribution test', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [url] } } });
const client = createPublicClient({ chain, transport: http(url) });
assert.equal(await client.getChainId(), 31337);
assert.match(await client.request({ method: 'web3_clientVersion' }), /ganache/i);
const accounts = await client.request({ method: 'eth_accounts' });
assert.ok(accounts.length >= 4);
const [owner, operator, treasury, buyer] = accounts;
const wallet = account => createWalletClient({ account, chain, transport: http(url) });
const source = readFileSync('src/proposals/AjopPurchaseDistributionProposal.sol', 'utf8');
const mock = `// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;
import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
contract TestStable is ERC20 {
 constructor() ERC20('Test stable', 'TUSD') {}
 function mint(address to, uint256 amount) external { _mint(to, amount); }
}`;
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source }, 'TestStable.sol': { content: mock } }, settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const result = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: `Import missing: ${name}` }; }
} }));
const errors = (result.errors ?? []).filter(e => e.severity === 'error');
assert.equal(errors.length, 0, errors.map(e => e.formattedMessage).join('\n'));
const proposal = result.contracts['Proposal.sol'].AjopPurchaseDistributionProposal;
const stable = result.contracts['TestStable.sol'].TestStable;
async function deploy(artifact, args = []) {
  const hash = await wallet(owner).deployContract({ abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`, args, gas: 7_000_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
  assert.ok(receipt.contractAddress);
  return receipt.contractAddress;
}
async function write(account, address, abi, functionName, args = [], value = 0n) {
  const hash = await wallet(account).writeContract({ address, abi, functionName, args, value, gas: 1_000_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
}
const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
const unit = 10n ** 18n;
const supply = 42_000_000_000_000n * unit;
const stableAddress = await deploy(stable);
// Illustrative prices only, chosen for test arithmetic. The mock uses 18 decimals.
const token = await deploy(proposal, [supply, operator, treasury, owner, stableAddress, unit, 1000n]);
await write(owner, stableAddress, stable.abi, 'mint', [buyer, 100n * unit]);
await write(buyer, stableAddress, stable.abi, 'approve', [token, 100n * unit]);

await test('initial allocation is 5% operator and 95% sale inventory', async () => {
  assert.equal(await read(token, proposal.abi, 'totalSupply'), supply);
  assert.equal(await read(token, proposal.abi, 'balanceOf', [operator]), supply / 20n);
  assert.equal(await read(token, proposal.abi, 'balanceOf', [token]), supply * 19n / 20n);
});
await test('stablecoin payment delivers AJOP and goes directly to treasury', async () => {
  await write(buyer, token, proposal.abi, 'buyWithStablecoin', [2n * unit, 2n * unit]);
  assert.equal(await read(stableAddress, stable.abi, 'balanceOf', [treasury]), 2n * unit);
  assert.equal(await read(token, proposal.abi, 'balanceOf', [buyer]), 2n * unit);
  assert.equal(await read(token, proposal.abi, 'sold'), 2n * unit);
});
await test('ETH purchase and rounding are reflected in inventory', async () => {
  assert.equal(await read(token, proposal.abi, 'quoteEth', [unit + 1n]), 1001n);
  await write(buyer, token, proposal.abi, 'buyWithEth', [unit], 1000n);
  assert.equal(await read(token, proposal.abi, 'sold'), 3n * unit);
  assert.equal(await read(token, proposal.abi, 'balanceOf', [buyer]), 3n * unit);
});
await test('rejects excess inventory, wrong payment, and unauthorized pause', async () => {
  const simulate = (functionName, args, value = 0n, account = buyer) => client.simulateContract({ address: token, abi: proposal.abi, account, functionName, args, value });
  await assert.rejects(simulate('buyWithStablecoin', [supply, supply]));
  await assert.rejects(simulate('buyWithStablecoin', [unit, 0n]));
  await assert.rejects(simulate('buyWithEth', [unit], 999n));
  await assert.rejects(simulate('pause', []));
  await write(owner, token, proposal.abi, 'pause');
  await assert.rejects(simulate('buyWithEth', [unit], 1000n));
  await write(owner, token, proposal.abi, 'unpause');
});
