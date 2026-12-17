import { WalletAccountReadOnlyEvm } from '@tetherto/wdk-wallet-evm';

export const BASE_CHAIN_ID = 8453;
export const BASE_USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const ZERO = '0x' + '0'.repeat(40);

function address(value, name) {
  if (typeof value !== 'string' || !/^0x[0-9a-f]{40}$/i.test(value) || value.toLowerCase() === ZERO) {
    throw new TypeError(`Invalid ${name} address.`);
  }
  return value.toLowerCase();
}

/** Read-only WDK quote for a direct Base USDC payment. Never signs or broadcasts. */
export async function quoteBaseUsdcPayment({ payer, recipient, amountAtomic, rpcUrl }, {
  fetchImpl = globalThis.fetch, WalletAccount = WalletAccountReadOnlyEvm,
} = {}) {
  payer = address(payer, 'payer');
  recipient = address(recipient, 'recipient');
  if (payer === recipient) throw new TypeError('Payer and recipient must differ.');
  if (typeof amountAtomic !== 'string' || !/^[1-9][0-9]{0,77}$/.test(amountAtomic) || BigInt(amountAtomic) >= (1n << 256n)) {
    throw new TypeError('amountAtomic must be a positive uint256 decimal string.');
  }
  let url;
  try { url = new URL(rpcUrl); } catch { throw new TypeError('An HTTPS RPC URL is required.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new TypeError('An HTTPS RPC URL without userinfo or fragment is required.');
  }
  // The URL may contain a provider credential. Do not include it in errors or output.
  try {
    const response = await fetchImpl(url.href, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    });
    if (!response.ok) throw new Error();
    const body = await response.json();
    if (body.id !== 1 || body.jsonrpc !== '2.0' || body.result !== '0x2105') throw new Error();
  } catch { throw new Error('RPC did not confirm Base mainnet.'); }

  try {
    const account = new WalletAccount(payer, { provider: url.href, chainId: BASE_CHAIN_ID });
    const balance = await account.getTokenBalance(BASE_USDC);
    if (typeof balance !== 'bigint' || balance < 0n) throw new Error();
    const sufficientTokenBalance = balance >= BigInt(amountAtomic);
    const quote = sufficientTokenBalance
      ? await account.quoteTransfer({ token: BASE_USDC, recipient, amount: BigInt(amountAtomic) }) : null;
    if (sufficientTokenBalance && (typeof quote?.fee !== 'bigint' || quote.fee < 0n)) throw new Error();
    return {
      chainId: BASE_CHAIN_ID, token: BASE_USDC, tokenDecimals: 6, payer, recipient, amountAtomic,
      payerBalanceAtomic: balance.toString(), sufficientTokenBalance,
      executionFeeEstimateWei: quote ? quote.fee.toString() : null,
      quoteStatus: quote ? 'estimated' : 'insufficient_token_balance', settlementVerified: false,
    };
  } catch { throw new Error('WDK could not obtain a read-only balance and fee estimate.'); }
}
