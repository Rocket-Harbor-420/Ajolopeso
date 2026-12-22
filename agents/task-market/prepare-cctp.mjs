import { createPublicClient, http } from 'viem';
import { pathToFileURL } from 'node:url';
import { prepareCctpUnsigned } from './cctp-unsigned.mjs';

async function main() {
  const args = process.argv.slice(2), opts = {};
  const names = ['--source','--sender','--recipient','--amount','--max-fee','--rpc'];
  for (let i=0; i<args.length; i+=2) {
    if (!names.includes(args[i]) || !args[i+1] || Object.hasOwn(opts,args[i])) throw Error('Invalid arguments');
    opts[args[i]] = args[i+1];
  }
  let rpc;
  try { rpc = new URL(opts['--rpc'] ?? process.env.AJOP_SOURCE_RPC); } catch { throw Error('A trusted HTTPS RPC is required'); }
  if (rpc.protocol !== 'https:' || rpc.username || rpc.password) throw Error('A trusted HTTPS RPC is required');
  const client = createPublicClient({transport:http(rpc.href,{timeout:15000,retryCount:1})});
  const result = await prepareCctpUnsigned({source:opts['--source'],sender:opts['--sender'],
    recipient:opts['--recipient'],amountUsdc:opts['--amount'],maxFeeUsdc:opts['--max-fee'],client});
  console.log(JSON.stringify(result,null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (error) {
    // RPC errors can contain endpoint credentials. Do not print their details.
    console.error(error instanceof Error && !/https?:|authorization|api.?key/i.test(error.message)
      && !error.message.includes('Request') ? error.message : 'RPC or quote unavailable');
    process.exitCode = 1;
  }
}
