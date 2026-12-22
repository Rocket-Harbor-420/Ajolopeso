import { pathToFileURL } from 'node:url';
import { baseUsdcUnits, fundingSteps, sources, circleSource } from './funding-route-plan.mjs';
import { baseReader, readSaleQuote, deployment } from './funding-route-quote.mjs';

async function main() {
  const args = process.argv.slice(2), options = {};
  for (let i=0;i<args.length;i+=2) {
    if (!['--source','--base-usdc','--rpc'].includes(args[i]) || !args[i+1] || options[args[i]]) throw Error('Invalid arguments');
    options[args[i]] = args[i+1];
  }
  const source = options['--source'], units = baseUsdcUnits(options['--base-usdc']);
  const steps = fundingSteps(source);
  const quote = await readSaleQuote(baseReader(options['--rpc']),units);
  console.log(JSON.stringify({source:sources[source].name,sourceDomain:sources[source].domain,
    destination:'Base',baseUsdcAtomic:String(units),...quote,sale:deployment.sale,token:deployment.token,
    steps,circleSource,taskIntake:'https://github.com/Rocket-Harbor-420/Ajolopeso/issues/new?template=agent-task.yml',
    warning:'Read only. Net Base USDC excludes bridge fees. No transfer, approval, task opening or payment was made.'},null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (error) { console.error(error.shortMessage ?? error.message); process.exitCode=1; }
}
