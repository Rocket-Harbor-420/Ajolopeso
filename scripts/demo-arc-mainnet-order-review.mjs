import { reviewArcMainnetOrder } from '../sdk/arc-mainnet-order-review.js';

// Public third-party receipt. This is not an Ajolopeso sale or payment.
const order = {
  orderId: 'public_mainnet_demo_001',
  transactionHash: '0x387a007076b6263d993ca60b17fc4d694e6ba7294a9ac687a1adc17fe845c176',
  recipient: '0x82916bee18fcef517b26c72d7cb5f13694e1db41',
  payer: '0xa94ae34f17bfad3d22458f05ce77cb2b5d970876',
  amountAtomic6: '777743450',
};
const rpcUrls = [process.env.ARC_MAINNET_RPC_URL || 'https://rpc.mainnet.arc.io',
  process.env.ARC_MAINNET_RPC_FALLBACK_URL || 'https://arc.drpc.org'];
const result = await reviewArcMainnetOrder(order, { rpcUrls });
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), purpose: 'public third-party mainnet sample; no Ajolopeso payment',
  rpcOrigins: rpcUrls.map(url => new URL(url).origin), result }, null, 2));
if (result.state !== 'match_candidate') process.exitCode = 1;
