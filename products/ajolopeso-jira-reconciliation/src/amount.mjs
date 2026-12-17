// USDC has six decimals on Base. Reject excess precision instead of rounding.
export function usdcToAtomic(value) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,71})(\.[0-9]{1,6})?$/.test(value)) {
    throw new Error('Enter a positive USDC amount with up to six decimal places.');
  }
  const [whole, fraction = ''] = value.split('.');
  const atomic = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
  if (atomic <= 0n || atomic >= 2n ** 256n) throw new Error('USDC amount is outside the supported range.');
  return atomic.toString();
}
