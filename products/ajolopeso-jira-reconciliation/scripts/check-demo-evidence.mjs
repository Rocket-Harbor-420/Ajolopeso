import { readFile } from 'node:fs/promises';
import { verifyPayment } from '../src/verify.mjs';

// This public transfer is an example only, never a customer payment or revenue.
const input = JSON.parse(await readFile(new URL('./demo-public-input.json', import.meta.url), 'utf8'));
const proof = await verifyPayment(input);
let mismatchRejected = false;
try {
  await verifyPayment({ ...input, amount: (BigInt(input.amount) + 1n).toString() });
} catch (error) {
  if (error.message !== 'No unique matching USDC transfer was found.') throw error;
  mismatchRejected = true;
}
if (!mismatchRejected) throw new Error('The altered amount was unexpectedly accepted.');
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), proof, mismatchRejected,
  purpose: 'Public demonstration fixture only', revenueRecognized: false }, null, 2));
