import { reviewArcOrder } from './arc-order-review.js';

/** Read-only testnet review. A candidate never credits an order or transfers funds. */
export function reviewArcTestnetOrder(order, options = {}) {
  return reviewArcOrder(order, { ...options, chainId: 5042002 });
}
