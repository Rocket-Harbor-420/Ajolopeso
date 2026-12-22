import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';

// Starts an isolated, ephemeral loopback chain. Never accepts a production RPC or keys.
const require = createRequire(import.meta.url);
const ganache = require(process.env.AJOP_GANACHE_MODULE || 'ganache');
const mock = `// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;
import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
contract TestStable is ERC20 {
 uint8 private immutable d;
 constructor(uint8 decimals_) ERC20('Test stable', 'TEST') { d = decimals_; }
 function decimals() public view override returns (uint8) { return d; }
 function mint(address to, uint256 amount) external { _mint(to, amount); }
}`;
const source = readFileSync('src/proposals/AjopMultiAssetDistributionProposal.sol', 'utf8');
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source }, 'TestStable.sol': { content: mock } },
  settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: `Missing import ${name}` }; }
} }));
const errors = (output.errors || []).filter(e => e.severity === 'error');
assert.equal(errors.length, 0, errors.map(e => e.formattedMessage).join('\n'));
const proposal = output.contracts['Proposal.sol'].AjopMultiAssetDistributionProposal;
const stable = output.contracts['TestStable.sol'].TestStable;

await test('multi-asset distribution on isolated Ganache', async t => {
  const server = ganache.server({ chain: { chainId: 31337, hardfork: 'shanghai' }, logging: { quiet: true } });
  await server.listen(0, '127.0.0.1');
  try {
    const url = `http://127.0.0.1:${server.address().port}`;
    const chain = defineChain({ id: 31337, name: 'Local test', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [url] } } });
    const client = createPublicClient({ chain, transport: http(url) });
    assert.equal(await client.getChainId(), 31337);
    const [owner, operator, treasury, buyer] = await client.request({ method: 'eth_accounts' });
    const wallet = account => createWalletClient({ account, chain, transport: http(url) });
    const deploy = async (artifact, args) => {
      const hash = await wallet(owner).deployContract({ abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`, args, gas: 7_000_000n });
      const receipt = await client.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      assert.ok(receipt.contractAddress);
      return receipt.contractAddress;
    };
    const write = async (account, address, abi, functionName, args = [], value = 0n) => {
      const hash = await wallet(account).writeContract({ address, abi, functionName, args, value, gas: 1_000_000n });
      assert.equal((await client.waitForTransactionReceipt({ hash })).status, 'success');
    };
    const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
    const unit = 10n ** 18n;
    const supply = 42_000_000_000_000n * unit;
    const assets = [];
    for (const d of [6, 6, 18, 18]) assets.push(await deploy(stable, [d]));
    const prices = [1_000_000n, 1_000_000n, unit, unit];
    const args = [operator, treasury, owner, assets, prices, 1000n];
    const token = await deploy(proposal, args);
    const simulate = (functionName, args = [], value = 0n, account = buyer) => client.simulateContract({ address: token, abi: proposal.abi, account, functionName, args, value });
    await t.test('fixed supply, allocation and initial pause', async () => {
      assert.equal(await read(token, proposal.abi, 'totalSupply'), supply);
      assert.equal(await read(token, proposal.abi, 'balanceOf', [operator]), supply / 20n);
      assert.equal(await read(token, proposal.abi, 'balanceOf', [token]), supply * 19n / 20n);
      await assert.rejects(simulate('buyWithEth', [unit], 1000n));
      await assert.rejects(simulate('unpause'));
      await write(owner, token, proposal.abi, 'unpause');
    });
    await t.test('each distinct stablecoin pays treasury and delivers AJOP', async () => {
      for (let i = 0; i < assets.length; i++) {
        await write(owner, assets[i], stable.abi, 'mint', [buyer, prices[i] * 2n]);
        await write(buyer, assets[i], stable.abi, 'approve', [token, prices[i] * 2n]);
        assert.equal(await read(token, proposal.abi, 'quoteStablecoin', [assets[i], unit]), prices[i]);
        await write(buyer, token, proposal.abi, 'buyWithStablecoin', [assets[i], unit, prices[i]]);
        assert.equal(await read(assets[i], stable.abi, 'balanceOf', [treasury]), prices[i]);
      }
      assert.equal(await read(token, proposal.abi, 'balanceOf', [buyer]), 4n * unit);
    });
    await t.test('ETH, rounding and rejection paths', async () => {
      assert.equal(await read(token, proposal.abi, 'quoteEth', [unit + 1n]), 1001n);
      await write(buyer, token, proposal.abi, 'buyWithEth', [unit], 1000n);
      assert.equal(await read(token, proposal.abi, 'sold'), 5n * unit);
      await assert.rejects(simulate('buyWithStablecoin', [treasury, unit, 1n]));
      await assert.rejects(simulate('buyWithStablecoin', [assets[0], unit, 0n]));
      await assert.rejects(simulate('buyWithEth', [unit], 999n));
      await assert.rejects(simulate('buyWithEth', [supply], 1000n));
      await assert.rejects(simulate('pause'));
      await write(owner, token, proposal.abi, 'pause');
      await assert.rejects(simulate('buyWithEth', [unit], 1000n));
    });
    await t.test('duplicate payment assets are rejected at deployment', async () => {
      await assert.rejects(client.simulateContract({ address: token, abi: proposal.abi, account: owner, functionName: 'renounceOwnership' }));
      const data = await wallet(owner).deployContract({ abi: proposal.abi, bytecode: `0x${proposal.evm.bytecode.object}`,
        args: [operator, treasury, owner, [assets[0], assets[0], assets[2], assets[3]], prices, 1000n], gas: 7_000_000n });
      assert.equal((await client.waitForTransactionReceipt({ hash: data })).status, 'reverted');
    });
  } finally {
    await server.close();
  }
});
