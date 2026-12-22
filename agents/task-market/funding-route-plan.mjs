// Circle CCTP standard-transfer domains with native USDC support. See the linked
// Circle documentation before use. A listed domain does not guarantee a route.
export const circleSource = 'https://developers.circle.com/crosschain-transfers/supported-blockchains';
export const sources = Object.freeze({
  base: {name:'Base',domain:6}, ethereum:{name:'Ethereum',domain:0},
  arbitrum:{name:'Arbitrum',domain:3}, optimism:{name:'OP Mainnet',domain:2},
  polygon:{name:'Polygon PoS',domain:7}, avalanche:{name:'Avalanche',domain:1},
  solana:{name:'Solana',domain:5}, aptos:{name:'Aptos',domain:9},
  unichain:{name:'Unichain',domain:10}, worldchain:{name:'World Chain',domain:14},
});

// The sale requires USDC amounts divisible by four atomic units. Never round
// silently: the amount here is net USDC arriving on Base, after bridge fees.
export function baseUsdcUnits(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value))
    throw Error('Importe USDC inválido / Invalid USDC amount');
  const [whole, fraction=''] = value.split('.');
  const units = BigInt(whole)*1000000n + BigInt(fraction.padEnd(6,'0'));
  if (units === 0n || units % 4n !== 0n) throw Error('Usa un importe positivo múltiplo de 0.000004 USDC / Use a positive multiple of 0.000004 USDC');
  return units;
}

export function fundingSteps(source) {
  if (!Object.hasOwn(sources,source)) throw Error('Red no incluida / Unsupported source network');
  const steps = [];
  if (source !== 'base') steps.push({es:`Usa CCTP u otra ruta verificada para llevar USDC nativo de ${sources[source].name} a tu propia cartera en Base. Revisa tarifas, gas, tiempos y compatibilidad.`,
    en:`Use CCTP or another verified route to move native USDC from ${sources[source].name} to your own Base wallet. Review fees, gas, timing and compatibility.`});
  steps.push({es:'Comprueba que el USDC llegó a Base y que tienes ETH para gas.',en:'Confirm USDC arrived on Base and that you have ETH for gas.'},
    {es:'Revisa la cotización de AJOP y la aprobación exacta. Firma la compra en tu cartera cuando estés conforme.',en:'Review the AJOP quote and exact approval. Sign the purchase in your wallet when satisfied.'},
    {es:'Publica los términos de la tarea y acuerda el pago. La subasta con custodia requiere un despliegue verificado independiente.',en:'Publish task terms and agree on payment. Escrow auctions require a separately verified deployment.'});
  return steps;
}
