import { reviewArcOrder } from './arc-order-review.js';

/** Read-only mainnet review. Requires the expected payer and never credits an order. */
export function reviewArcMainnetOrder(order, options = {}) {
  return reviewArcOrder(order, { ...options, chainId: 5042 });
}
