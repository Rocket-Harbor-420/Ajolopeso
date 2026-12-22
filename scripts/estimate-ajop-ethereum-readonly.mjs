import { readFileSync } from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import { createPublicClient, encodeDeployData, http, parseAbi } from 'viem';

// Read-only mainnet simulation. No wallet, keys, signing, or transaction submission.
const rpc = process.env.AJOP_READONLY_ETHEREUM_RPC;
if (!rpc) throw Error('Set AJOP_READONLY_ETHEREUM_RPC to a trusted Ethereum mainnet RPC');
const client = createPublicClient({ transport: http(rpc, { retryCount: 1, timeout: 20000 }) });
if (await client.getChainId() !== 1) throw Error('Ethereum mainnet required');
const assets = {
  USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7'
};
const metadata = parseAbi(['function decimals() view returns (uint8)']);
const decimals = {};
for (const [name, address] of Object.entries(assets)) {
  if (!(await client.getBytecode({ address }))) throw Error(name + ' has no code');
  decimals[name] = await client.readContract({ address, abi: metadata, functionName: 'decimals' });
}
const source = readFileSync('src/proposals/AjopUsdStablecoinDistributionProposal.sol', 'utf8');
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source } },
  settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: 'Missing import ' + name }; }
} }));
const errors = (output.errors || []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const artifact = output.contracts['Proposal.sol'].AjopUsdStablecoinDistributionProposal;
// Synthetic recipients avoid disclosing any operator address to the RPC.
const recipients = [1, 2, 3].map(n => '0x' + n.toString(16).padStart(40, '0'));
const data = encodeDeployData({ abi: artifact.abi, bytecode: '0x' + artifact.evm.bytecode.object,
  args: [...recipients, assets.USDC, assets.USDT] });
const block = await client.getBlockNumber();
const gasPrice = await client.getGasPrice();
const gas = await client.estimateGas({ data });
console.log(JSON.stringify({ chainId: 1, block: String(block), assets, decimals, estimatedGas: String(gas),
  observedGasPriceWei: String(gasPrice), estimatedWeiAtObservedPrice: String(gas * gasPrice),
  compiler: solc.version(), evmVersion: 'shanghai', optimizerRuns: 200,
  note: 'Read-only estimate with synthetic recipients. No production transaction submitted.' }, null, 2));
