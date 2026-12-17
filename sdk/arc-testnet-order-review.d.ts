import type { ArcUsdcTransfer } from './arc-usdc-inspector.js';

export interface ArcTestnetOrder {
  orderId: string;
  transactionHash: string;
  recipient: string;
  payer?: string | null;
  /** USDC amount in six-decimal atomic units, as a positive decimal integer. */
  amountAtomic6: string;
}
export function reviewArcTestnetOrder(order: ArcTestnetOrder, options: {
  rpcUrls: [string, string];
  fetchImpl?: typeof fetch;
}): Promise<{
  state: 'not_found' | 'canonicality_pending' | 'finality_pending' | 'inconclusive' | 'ambiguous' | 'mismatch' | 'match_candidate';
  credited: false;
  orderId?: string;
  chainId?: number;
  transactionHash?: string;
  blockHash?: string;
  blockNumber?: string;
  receiptKey?: string;
  transfer?: ArcUsdcTransfer;
}>;
