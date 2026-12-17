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
const source = readFileSync('src/proposals/AjopUsdStablecoinDistributionProposal.sol', 'utf8');
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source }, 'TestStable.sol': { content: mock } },
  settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: `Missing import ${name}` }; }
} }));
const errors = (output.errors || []).filter(e => e.severity === 'error');
assert.equal(errors.length, 0, errors.map(e => e.formattedMessage).join('\n'));
const proposal = output.contracts['Proposal.sol'].AjopUsdStablecoinDistributionProposal;
const stable = output.contracts['TestStable.sol'].TestStable;

await test('USD stablecoin distribution on isolated Ganache', async t => {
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
      return receipt.contractAddress;
    };
    const write = async (account, address, abi, functionName, args = []) => {
      const hash = await wallet(account).writeContract({ address, abi, functionName, args, gas: 1_000_000n });
      assert.equal((await client.waitForTransactionReceipt({ hash })).status, 'success');
    };
    const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
    const unit = 10n ** 18n;
    const supply = 42_000_000_000_000n * unit;
    const payment = await deploy(stable, [6]);
    const lot = 1_000_000n * unit;
    const lotPrice = 4_500n; // Illustrative: 0.0045 test USDC per million AJOP.
    const token = await deploy(proposal, [operator, treasury, owner, payment, lotPrice, lot]);
    const simulate = (functionName, args = [], account = buyer, value = 0n) => client.simulateContract({ address: token, abi: proposal.abi, account, functionName, args, value });
    await t.test('fixed cap, allocation and initial pause', async () => {
      assert.equal(await read(token, proposal.abi, 'totalSupply'), supply);
      assert.equal(await read(token, proposal.abi, 'balanceOf', [operator]), supply / 20n);
      assert.equal(await read(token, proposal.abi, 'balanceOf', [token]), supply * 19n / 20n);
      await assert.rejects(simulate('buy', [lot, lotPrice]));
      await assert.rejects(simulate('unpause'));
      await write(owner, token, proposal.abi, 'unpause');
    });
    await t.test('payment goes to treasury and AJOP to buyer', async () => {
      await write(owner, payment, stable.abi, 'mint', [buyer, 9_000n]);
      await write(buyer, payment, stable.abi, 'approve', [token, 9_000n]);
      assert.equal(await read(token, proposal.abi, 'quote', [unit]), 1n);
      assert.equal(await read(token, proposal.abi, 'quote', [lot]), lotPrice);
      assert.equal(await read(token, proposal.abi, 'quote', [lot + 1n]), lotPrice + 1n);
      assert.equal(await read(token, proposal.abi, 'quote', [supply]), 189_000_000_000n);
      await write(buyer, token, proposal.abi, 'buy', [lot, lotPrice]);
      assert.equal(await read(payment, stable.abi, 'balanceOf', [treasury]), lotPrice);
      assert.equal(await read(token, proposal.abi, 'balanceOf', [buyer]), lot);
      assert.equal(await read(token, proposal.abi, 'sold'), lot);
    });
    await t.test('rejects invalid amounts, limits, native ETH and unauthorized pause', async () => {
      await assert.rejects(simulate('buy', [0n, 1n]));
      await assert.rejects(simulate('buy', [supply, supply]));
      await assert.rejects(simulate('buy', [unit, 0n]));
      await assert.rejects(simulate('buy', [lot, lotPrice], buyer, 1n));
      await assert.rejects(simulate('pause'));
      await write(owner, token, proposal.abi, 'pause');
      await assert.rejects(simulate('buy', [lot, lotPrice]));
    });
  } finally { await server.close(); }
});
