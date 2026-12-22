import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, http } from 'viem';

const require = createRequire(import.meta.url);
const ganache = require(process.env.AJOP_GANACHE_MODULE || 'ganache');
const source = readFileSync('src/proposals/AjopUsdStablecoinDistributionProposal.sol', 'utf8');
const mock = `// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;
contract MockPayment {
  function decimals() external pure returns (uint8) { return 6; }
}`;
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source }, 'Mock.sol': { content: mock } },
  settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: 'Missing import ' + name }; }
} }));
const errors = (output.errors || []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const proposal = output.contracts['Proposal.sol'].AjopUsdStablecoinDistributionProposal;
const mockArtifact = output.contracts['Mock.sol'].MockPayment;
const server = ganache.server({ chain: { chainId: 31337, hardfork: 'shanghai' }, logging: { quiet: true } });
await server.listen(0, '127.0.0.1');
try {
  const url = `http://127.0.0.1:${server.address().port}`;
  const chain = defineChain({ id: 31337, name: 'Local test', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [url] } } });
  const client = createPublicClient({ chain, transport: http(url) });
  if (await client.getChainId() !== 31337) throw Error('Unexpected chain');
  const [owner, operator, treasury] = await client.request({ method: 'eth_accounts' });
  const wallet = createWalletClient({ account: owner, chain, transport: http(url) });
  const addresses = [];
  for (let i = 0; i < 2; i++) {
    const hash = await wallet.deployContract({ abi: mockArtifact.abi, bytecode: `0x${mockArtifact.evm.bytecode.object}`, gas: 1_000_000n });
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success' || !receipt.contractAddress) throw Error('Mock deployment failed');
    addresses.push(receipt.contractAddress);
  }
  const data = encodeDeployData({ abi: proposal.abi, bytecode: `0x${proposal.evm.bytecode.object}`, args: [operator, treasury, owner, ...addresses] });
  const gas = await client.estimateGas({ account: owner, data });
  const hash = await wallet.sendTransaction({ data, gas: gas + 100_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw Error('Local deployment failed');
  const scenarios = [1n, 10n, 30n].map(gwei => ({
    gwei: Number(gwei), estimatedEth: (Number(gas) * Number(gwei) / 1e9).toFixed(9)
  }));
  console.log(JSON.stringify({ environment: 'isolated local Ganache, mock payment tokens', compiler: solc.version(),
    evmVersion: 'shanghai', optimizerRuns: 200, estimatedGas: String(gas), localGasUsed: String(receipt.gasUsed),
    scenarios, excludes: ['network fee volatility', 'unpause and user transactions', 'liquidity', 'infrastructure', 'legal and operating costs'] }, null, 2));
} finally { await server.close(); }
