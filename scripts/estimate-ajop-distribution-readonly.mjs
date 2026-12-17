import {readFile} from 'node:fs/promises';
import {createPublicClient, http, isAddress, parseAbi} from 'viem';
import {buildPackage, validateConfig} from './prepare-ajop-stablecoin-distribution.mjs';

// Read-only RPC calls. This program cannot sign or submit a transaction.
try {
  const [configPath, sender, ...extra] = process.argv.slice(2);
  const rpc = process.env.AJOP_READONLY_RPC;
  if (!configPath || !sender || extra.length || !isAddress(sender) || !rpc)
    throw Error('Usage: AJOP_READONLY_RPC must be set; node scripts/estimate-ajop-distribution-readonly.mjs CONFIG.json SENDER_ADDRESS');
  const endpoint = new URL(rpc);
  if (endpoint.protocol !== 'https:' && endpoint.hostname !== '127.0.0.1' && endpoint.hostname !== 'localhost')
    throw Error('Use an HTTPS RPC or a local loopback RPC');
  const input = JSON.parse(await readFile(configPath, 'utf8'));
  const config = validateConfig(input);
  const client = createPublicClient({transport:http(rpc,{retryCount:0,timeout:20000})});
  const chainId = await client.getChainId();
  if (BigInt(chainId) !== config.chainId) throw Error('RPC chain differs from configuration');
  const abi = parseAbi(['function decimals() view returns (uint8)']);
  for (const [token, precision] of [[config.usdc,config.usdcDecimals],[config.usdt,config.usdtDecimals]]) {
    const code = await client.getBytecode({address:token});
    if (!code || code === '0x') throw Error('Payment token has no code');
    if (await client.readContract({address:token,abi,functionName:'decimals'}) !== precision)
      throw Error('Payment token precision differs from configuration');
  }
  const {transaction,manifest} = buildPackage(input);
  const gas = await client.estimateGas({account:sender,data:transaction.data,value:0n});
  const gasPrice = await client.getGasPrice();
  const balance = await client.getBalance({address:sender});
  console.log(JSON.stringify({observedAt:new Date().toISOString(),chainId,
    block: String(await client.getBlockNumber()),estimatedGas:String(gas),
    observedGasPriceWei:String(gasPrice),estimatedFeeWei:String(gas*gasPrice),
    senderBalanceWei:String(balance),creationDataKeccak256:manifest.creationDataKeccak256,
    note:'Read-only estimate. Token identity and role control require independent verification. Fees may change. No transaction was submitted.'},null,2));
} catch (error) {
  // RPC errors can contain endpoint credentials. Do not print their raw messages.
  console.error('Read-only estimation failed. Check configuration, RPC availability, token contracts and sender funding locally.');
  process.exitCode=1;
}
