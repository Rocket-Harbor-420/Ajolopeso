import { pathToFileURL } from 'node:url';

const UNIT = 1_000_000n;
function integer(value, name, allowZero = false) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error(`${name} must be an integer`);
  const n = BigInt(value);
  if (!allowZero && n === 0n) throw new Error(`${name} must be positive`);
  return n;
}
function stableUnits(value, name) {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,6})?$/.test(value)) throw new Error(`${name} must have at most six decimal places`);
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * UNIT + BigInt(fraction.padEnd(6, '0'));
}
function stableText(n) {
  return `${n / UNIT}.${(n % UNIT).toString().padStart(6, '0')}`;
}
function ratioText(n, d, digits = 12) {
  const scale = 10n ** BigInt(digits);
  const rounded = (n * scale + d / 2n) / d;
  return `${rounded / scale}.${(rounded % scale).toString().padStart(digits, '0')}`;
}

// Scenario analysis only. No network calls, transactions, or price guarantees.
export function estimateFixedStablecoin({ supply, tokensPerStable, operatorBps, payment = '1', propertyValueUsd }) {
  const s = integer(supply, 'supply');
  const rate = integer(tokensPerStable, 'tokensPerStable');
  const bps = integer(operatorBps, 'operatorBps', true);
  if (bps > 10000n || (s * bps) % 10000n) throw new Error('operator allocation must be at most 100% and a whole number of tokens');
  const operator = s * bps / 10000n;
  const inventory = s - operator;
  const paid = stableUnits(payment, 'payment');
  const delivered = paid * rate;
  const exceeds = delivered > inventory * UNIT;
  const property = propertyValueUsd == null ? null : stableUnits(propertyValueUsd, 'propertyValueUsd');
  return {
    status: 'illustrative-unapproved',
    assumptions: ['One stablecoin unit is treated as one nominal USD, subject to depeg.',
      'Supply is a scenario maximum. FDV uses the fixed sale rate, not a market price.',
      'Property value is a separate operator declaration, not onchain collateral or a redemption right.',
      'Gross proceeds assume all inventory sells and exclude costs, taxes and restrictions.'],
    supply: s.toString(), operatorBps: bps.toString(), operatorTokens: operator.toString(),
    saleInventory: inventory.toString(), tokensPerStable: rate.toString(),
    unitPriceUsdNominal: ratioText(1n, rate), hypotheticalFdvUsd: ratioText(s, rate),
    maximumGrossStable: ratioText(inventory, rate, 6), paymentStable: stableText(paid),
    purchasedTokens: ratioText(delivered, UNIT, 6), withinInventory: !exceeds,
    declaredPropertyValueUsd: property == null ? null : stableText(property),
    priceIfPropertyValueWereUsedAsFdvUsd: property == null ? null : ratioText(property, UNIT * s, 18),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = Object.fromEntries(process.argv.slice(2).map(arg => {
      const match = /^--(supply|tokens-per-stable|operator-bps|payment|property-value-usd)=(.+)$/.exec(arg);
      if (!match) throw new Error('Use --supply=N --tokens-per-stable=N --operator-bps=N [--payment=N] [--property-value-usd=N]');
      return [match[1], match[2]];
    }));
    console.log(JSON.stringify(estimateFixedStablecoin({ supply: args.supply, tokensPerStable: args['tokens-per-stable'],
      operatorBps: args['operator-bps'], payment: args.payment, propertyValueUsd: args['property-value-usd'] }), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
