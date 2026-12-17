import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Planning only. This module cannot mint, sign, deploy, or accept payments.
export function planDistribution(supplyText) {
  if (typeof supplyText !== 'string' || !/^[1-9][0-9]*$/.test(supplyText)) {
    throw new TypeError('Supply must be an explicit positive integer in whole AJOP.');
  }
  const supply = BigInt(supplyText);
  if (supply % 20n !== 0n) throw new RangeError('Supply must be divisible by 20 for exact 5% allocation.');
  const operator = supply / 20n;
  return {
    scope: 'planning-only', supply: supply.toString(), operatorInitiallyUnlocked: operator.toString(),
    purchaseOnlyInventory: (supply - operator).toString(), operatorBps: 500, purchaseBps: 9500,
    otherAllocations: '0', proposedPaymentAssets: ['USDC on Base', 'ETH on Base'],
    deploymentApproved: false,
    unresolved: ['confirm numeric supply and maximum', 'confirm operator and treasury addresses',
      'approve assets, pricing and ETH conversion', 'define sale terms and cancellation/refunds',
      'replace incompatible vesting and milestone factory before deployment'],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/ajop-distribution-policy.mjs WHOLE_AJOP_SUPPLY');
  console.log(JSON.stringify(planDistribution(process.argv[2]), null, 2));
}
