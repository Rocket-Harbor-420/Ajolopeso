import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';
import { canonicalSourceBytes } from './production-source-manifest.mjs';

export function compileDaoCandidate({ evmVersion = 'cancun', includeTestToken = false } = {}) {
  const entry = 'src/launch/AjopDaoPurchaseLaunchCoordinator.sol';
  const read = file => canonicalSourceBytes(fs.readFileSync(file)).toString('utf8');
  const testToken = 'test/fixtures/MockDaoUsdc.sol';
  const sources = { [entry]: { content: read(entry) } };
  if (includeTestToken) sources[testToken] = { content: read(testToken) };
  const input = { language: 'Solidity', sources, settings: {
    evmVersion, viaIR: true, optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } }
  } };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (name.includes('..') || !/^(src\/[\w/.-]+\.sol|@openzeppelin\/contracts\/[\w/.-]+\.sol)$/.test(name)) {
      return { error: 'Unexpected import' };
    }
    try { return { contents: read(name.startsWith('@') ? path.join('node_modules', name) : name) }; }
    catch { return { error: 'Missing import' }; }
  } }));
  const errors = (output.errors ?? []).filter(e => e.severity === 'error');
  if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
  const names = [
    [entry, 'AjopDaoPurchaseLaunchCoordinator'],
    ['src/launch/AjopDaoPurchaseLaunchCoordinator.sol', 'AjopDaoPurchaseTokenDeployer'],
    ['src/launch/AjopDaoPurchaseBudgetVault.sol', 'AjopDaoPurchaseBudgetVault'],
    ['src/launch/AjopDaoPurchaseProceedsVault.sol', 'AjopDaoPurchaseProceedsVault'],
    ['src/sales/BaseUsdcAjopDaoPurchaseSale.sol', 'BaseUsdcAjopDaoPurchaseSale'],
    ['src/tokens/AjolopesoProgressive.sol', 'AjolopesoProgressive'],
    ['src/launch/AjopLiquidityManager.sol', 'AjopLiquidityManager']
  ];
  if (includeTestToken) names.push([testToken, 'MockDaoUsdc']);
  const contracts = Object.fromEntries(names.map(([file, name]) => {
    const contract = output.contracts[file]?.[name];
    if (!contract) throw Error('Missing contract: ' + name);
    const creationBytes = contract.evm.bytecode.object.length / 2;
    const runtimeBytes = contract.evm.deployedBytecode.object.length / 2;
    if (!creationBytes || creationBytes > 49152 || runtimeBytes > 24576) {
      throw Error(`EVM size limit exceeded for ${name}: ${creationBytes}/${runtimeBytes}`);
    }
    return [name, { ...contract, creationBytes, runtimeBytes }];
  }));
  return { compiler: solc.version(), contracts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = compileDaoCandidate();
  console.log(JSON.stringify({ compiler: result.compiler, contracts: Object.fromEntries(
    Object.entries(result.contracts).map(([name, c]) => [name, { creationBytes: c.creationBytes, runtimeBytes: c.runtimeBytes }])
  ), broadcast: false }, null, 2));
}
