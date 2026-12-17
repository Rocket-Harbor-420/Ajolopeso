export interface ProductionOrder {
  id: string;
  status: string;
  chainId: 8453;
  amountAtomic: string;
  recipient: string;
  tokenAddress: string;
  customerToken?: string;
  expiresAt: string;
  [key: string]: unknown;
}
export interface ProductionMerchantClient {
  createOrder(options: { amountAtomic: string; expectedPayer?: string; ttlSeconds?: number; idempotencyKey: string }): Promise<ProductionOrder>;
  listOrders(options?: { limit?: number; offset?: number; query?: string }): Promise<{ orders: ProductionOrder[]; total: number; nextOffset: number | null }>;
  requestFullRefund(orderId: string): Promise<Record<string, unknown>>;
  listRefunds(): Promise<{ refunds: Record<string, unknown>[] }>;
  verifyRefund(refundId: string, transactionHash: string, merchantAuthorization: string): Promise<Record<string, unknown>>;
}
export function createProductionMerchantClient(options: {
  apiOrigin: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}): ProductionMerchantClient;
