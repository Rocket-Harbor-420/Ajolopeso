import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import solc from 'solc';
import { decodeAbiParameters, encodeDeployData, getAddress, isAddress, keccak256, parseAbiParameters } from 'viem';

const required = name => {
  const value = process.env[name];
  if (!value) throw Error('Missing ' + name);
  return value;
};
const address = name => {
  const value = required(name);
  if (!isAddress(value, { strict: false }) || /^0x0{40}$/i.test(value)) throw Error('Invalid ' + name);
  return getAddress(value.toLowerCase());
};
const operator = address('AJOP_REVIEW_OPERATOR');
const treasury = address('AJOP_REVIEW_TREASURY');
const owner = address('AJOP_REVIEW_OWNER');
const output = path.resolve(required('AJOP_REVIEW_OUTPUT'));
const usdc = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const usdt = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
const source = readFileSync('src/proposals/AjopUsdStablecoinDistributionProposal.sol', 'utf8');
const input = { language: 'Solidity', sources: { 'Proposal.sol': { content: source } },
  settings: { evmVersion: 'shanghai', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const compiled = JSON.parse(solc.compile(JSON.stringify(input), { import: name => {
  try { return { contents: readFileSync(path.join(process.cwd(), 'node_modules', name), 'utf8') }; }
  catch { return { error: 'Missing import ' + name }; }
} }));
const errors = (compiled.errors || []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const artifact = compiled.contracts['Proposal.sol'].AjopUsdStablecoinDistributionProposal;
const args = [operator, treasury, owner, usdc, usdt];
const bytecode = '0x' + artifact.evm.bytecode.object;
const data = encodeDeployData({ abi: artifact.abi, bytecode, args });
const decoded = decodeAbiParameters(parseAbiParameters('address,address,address,address,address'), '0x' + data.slice(-320));
if (decoded.some((a, i) => a.toLowerCase() !== args[i].toLowerCase())) throw Error('Constructor verification failed');
const tx = { chainId: '0x1', value: '0x0', data };
const manifest = {
  reviewOnly: true, broadcastAllowed: false, network: 'Ethereum mainnet', chainId: 1,
  proposedRoles: { operator, treasury, owner }, paymentAssets: { USDC: usdc, USDT: usdt },
  maximumSupply: '42000000000000', operatorPercent: 5, salePercent: 95, ajopPerNominalStablecoin: 100,
  startsPaused: true, compiler: solc.version(), evmVersion: 'shanghai', optimizerRuns: 200,
  sourceSha256: createHash('sha256').update(source).digest('hex'),
  creationBytecodeKeccak256: keccak256(bytecode), deploymentDataKeccak256: keccak256(data),
  approvalsRequired: ['network', 'roles and recovery', 'gas budget', 'inventory policy', 'activation and legal conditions'],
  note: 'Unsigned review package. No RPC, signing, nonce, gas settings or broadcast. Proposed roles require operator approval.'
};
mkdirSync(output, { recursive: true });
writeFileSync(path.join(output, 'unsigned-deployment.json'), JSON.stringify(tx, null, 2) + '\n', { flag: 'wx' });
writeFileSync(path.join(output, 'review-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, deploymentDataKeccak256: manifest.deploymentDataKeccak256, reviewOnly: true }));
