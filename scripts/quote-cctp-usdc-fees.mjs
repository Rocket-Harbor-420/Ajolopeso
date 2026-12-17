import { quoteCctpUsdcFees } from '../sdk/cctp-fee-quote.js';

const [source, destination, amountUsdc, environment = 'mainnet'] = process.argv.slice(2);
try {
  if (process.argv.length < 5 || process.argv.length > 6) throw Error('usage');
  console.log(JSON.stringify(await quoteCctpUsdcFees({ source, destination, amountUsdc, environment }), null, 2));
} catch (error) {
  console.error(error.message === 'usage' ? 'Usage: node scripts/quote-cctp-usdc-fees.mjs base arc 10 [mainnet|testnet]' : error.message);
  process.exitCode = 1;
}
