import type { ArcTestnetOrder } from './arc-testnet-order-review.js';

export type ArcMainnetOrder = Omit<ArcTestnetOrder, 'payer'> & { payer: string };
export function reviewArcMainnetOrder(order: ArcMainnetOrder, options: {
  rpcUrls: [string, string];
  fetchImpl?: typeof fetch;
}): ReturnType<typeof import('./arc-testnet-order-review.js').reviewArcTestnetOrder>;
