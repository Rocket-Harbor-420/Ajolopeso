import { readFile } from 'node:fs/promises';
import { quoteBaseUsdcPayment } from '../quote.mjs';

// Public sample addresses only. This script never signs or broadcasts.
const rpcUrl = process.env.BASE_READONLY_RPC_URL || 'https://mainnet.base.org';
const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
try {
  const result = await quoteBaseUsdcPayment({
    payer: '0x1111111111111111111111111111111111111111',
    recipient: '0x2222222222222222222222222222222222222222',
    amountAtomic: '1000000',
    rpcUrl,
  });
  console.log(JSON.stringify({
    checkedAt: new Date().toISOString(),
    evidenceType: 'public-readonly-advisory',
    provider: process.env.BASE_READONLY_RPC_URL ? 'operator-configured' : 'Base public RPC',
    wdkVersion: manifest.dependencies['@tetherto/wdk-wallet-evm'],
    ...result,
    limitations: ['single RPC', 'fee estimate may omit L1 data fees', 'no signature or transfer', 'not settlement evidence'],
  }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
