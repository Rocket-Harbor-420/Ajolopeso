import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, http, keccak256, parseAbi } from 'viem';

// Replays unsigned creation only on an isolated in-process chain.
const dir = process.env.AJOP_REVIEW_PACKAGE;
if (!dir) throw Error('Set AJOP_REVIEW_PACKAGE');
const tx = JSON.parse(readFileSync(path.join(dir, 'unsigned-deployment.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(path.join(dir, 'review-manifest.json'), 'utf8'));
assert.equal(manifest.reviewOnly, true);
assert.equal(tx.chainId, '0x1');
assert.equal(tx.value, '0x0');
assert.equal(keccak256(tx.data), manifest.deploymentDataKeccak256);
const source = readFileSync('src/proposals/AjopUsdStablecoinDistributionProposal.sol', 'utf8');
const mock = 'pragma solidity ^0.8.20; contract Mock { function decimals() external pure returns(uint8) { return 6; } }';
const input = { language: 'Solidity', sources: { 'P.sol': { content: source }, 'M.sol': { content: mock } },
  settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi','evm.deployedBytecode.object'] } } } };
const compiled = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: 'Missing ' + name }; }
} }));
const errors = (compiled.errors || []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const abi = compiled.contracts['P.sol'].AjopUsdStablecoinDistributionProposal.abi;
const mockCode = '0x' + compiled.contracts['M.sol'].Mock.evm.deployedBytecode.object;
const require = createRequire(import.meta.url);
const ganache = require(process.env.AJOP_GANACHE_MODULE || 'ganache');
const server = ganache.server({ chain: { chainId: 31337, hardfork: 'shanghai' }, logging: { quiet: true } });
await server.listen(0, '127.0.0.1');
try {
  const url = 'http://127.0.0.1:' + server.address().port;
  const chain = defineChain({ id: 31337, name: 'Review replay', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [url] } } });
  const client = createPublicClient({ chain, transport: http(url) });
  assert.equal(await client.getChainId(), 31337);
  for (const asset of Object.values(manifest.paymentAssets)) {
    await client.request({ method: 'evm_setAccountCode', params: [asset, mockCode] });
  }
  const [sender] = await client.request({ method: 'eth_accounts' });
  const wallet = createWalletClient({ account: sender, chain, transport: http(url) });
  const hash = await wallet.sendTransaction({ data: tx.data, value: 0n, gas: 7_000_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, 'success');
  const read = (functionName, args = []) => client.readContract({ address: receipt.contractAddress, abi, functionName, args });
  assert.equal((await read('owner')).toLowerCase(), manifest.proposedRoles.owner.toLowerCase());
  assert.equal((await read('treasury')).toLowerCase(), manifest.proposedRoles.treasury.toLowerCase());
  assert.equal(await read('totalSupply'), 42_000_000_000_000n * 10n ** 18n);
  assert.equal(await read('balanceOf', [manifest.proposedRoles.operator]), 2_100_000_000_000n * 10n ** 18n);
  assert.equal(await read('paused'), true);
  for (const asset of Object.values(manifest.paymentAssets)) {
    assert.equal(await read('quote', [asset, 100n * 10n ** 18n]), 1_000_000n);
  }
  console.log(JSON.stringify({ localChainId: 31337, status: 'verified', gasUsed: String(receipt.gasUsed), paused: true, broadcastToMainnet: false }));
} finally { await server.close(); }
