/** Call only from a user-initiated connect action. No signature or transfer is requested. */
export async function connectBasePayer(provider) {
  if (!provider || typeof provider.request !== 'function') throw new Error('EIP-1193 wallet required.');
  const chainId = await provider.request({ method: 'eth_chainId' });
  if (typeof chainId !== 'string' || chainId.toLowerCase() !== '0x2105') {
    throw new Error('Select Base mainnet in your wallet before connecting.');
  }
  const accounts = await provider.request({ method: 'eth_requestAccounts' });
  const currentChain = await provider.request({ method: 'eth_chainId' });
  if (typeof currentChain !== 'string' || currentChain.toLowerCase() !== '0x2105') {
    throw new Error('Network changed while connecting.');
  }
  const payer = accounts?.[0];
  if (!Array.isArray(accounts) || typeof payer !== 'string' || !/^0x[0-9a-f]{40}$/i.test(payer) || /^0x0{40}$/i.test(payer)) {
    throw new Error('Wallet did not return a valid account.');
  }
  return { chainId: 8453, payer: payer.toLowerCase() };
}
