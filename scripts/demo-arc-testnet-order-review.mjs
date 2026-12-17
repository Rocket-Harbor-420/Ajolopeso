import { reviewArcTestnetOrder } from '../sdk/arc-testnet-order-review.js';

// Public third-party testnet transaction. This sample does not represent a sale.
const order = {
  orderId: 'public_demo_001',
  transactionHash: '0x2e4a70281baa3b9933ddf372c31b2560147ccf238e11ecfc33ad12a2a522bb56',
  recipient: '0xd9541b0abf9f43d0e6a6ae91915b04078cd6cb2c',
  payer: '0x5794a8284a29493871fbfa3c4f343d42001424d6',
  amountAtomic6: '3469631',
};
const rpcUrls = ['https://rpc.testnet.arc.io', 'https://rpc.drpc.testnet.arc.io'];
const result = await reviewArcTestnetOrder(order, { rpcUrls });
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), purpose: 'public third-party testnet sample; no Ajolopeso payment', rpcOrigins: rpcUrls, result }, null, 2));
if (result.state !== 'match_candidate') process.exitCode = 1;
