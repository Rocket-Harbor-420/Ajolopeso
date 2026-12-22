import { createPublicClient, http, parseAbi, keccak256 } from 'viem';

export const deployment = Object.freeze({
  chainId:8453,
  sale:'0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6',
  token:'0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B',
  usdc:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  saleCodeHash:'0x87ceda69afe7861ca48066315781b914763a3b9943b82b1a3d4f6c6ec745cd9f',
  deploymentBlock:73655947n,
});
const abi = parseAbi(['function token() view returns (address)','function USDC() view returns (address)',
  'function paused() view returns (bool)','function quote(uint256) view returns (uint256)']);
const same = (a,b) => a.toLowerCase() === b.toLowerCase();

// Read only. The quote is a finalized-block observation, never a guarantee.
export async function readSaleQuote(client, units) {
  if (units <= 0n || units % 4n) throw Error('Invalid USDC amount');
  if (await client.getChainId() !== deployment.chainId) throw Error('Unexpected network');
  const block = await client.getBlock({blockTag:'finalized'});
  if (block.number == null || !block.hash) throw Error('Finalized block unavailable');
  if (block.number < deployment.deploymentBlock) throw Error('RPC finalized block predates sale deployment');
  const code = await client.getBytecode({address:deployment.sale,blockNumber:block.number});
  if (!code || !same(keccak256(code),deployment.saleCodeHash)) throw Error('Sale code mismatch');
  const read = (functionName,args=[]) => client.readContract({address:deployment.sale,abi,functionName,args,blockNumber:block.number});
  const [token,usdc,paused] = await Promise.all([read('token'),read('USDC'),read('paused')]);
  if (!same(token,deployment.token) || !same(usdc,deployment.usdc)) throw Error('Sale dependencies mismatch');
  if (paused) throw Error('Sale paused');
  const ajop = await read('quote',[units]);
  if (ajop <= 0n) throw Error('Empty quote');
  return {ajopAtomic:ajop.toString(),block:String(block.number),blockHash:block.hash};
}

export function baseReader(rpc='https://mainnet.base.org') {
  if (!/^https:\/\//.test(rpc)) throw Error('HTTPS RPC required');
  return createPublicClient({transport:http(rpc,{timeout:15000,retryCount:1})});
}
