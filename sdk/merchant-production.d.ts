export interface ProductionOrder {
  id: string;
  status: string;
  chainId: 8453;
  amountAtomic: string;
  recipient: string;
  tokenAddress: string;
  customerToken?: string;
  merchantName?: string | null;
  description?: string | null;
  paymentState?: "pending" | "in_review" | "confirmed" | "expired" | "cancelled" | "refund_requested" | "refunded";
  refundTransactionHash?: string | null;
  expiresAt: string;
  [key: string]: unknown;
}
export interface ProductionMerchantClient {
  createOrder(options: { amountAtomic: string; expectedPayer?: string; description?: string; ttlSeconds?: number; idempotencyKey: string }): Promise<ProductionOrder>;
  listOrders(options?: { limit?: number; offset?: number; query?: string }): Promise<{ orders: ProductionOrder[]; total: number; nextOffset: number | null }>;
  accountingReport(): Promise<Record<string, unknown>>;
  appendAccountingEntry(entry: Record<string, unknown>, idempotencyKey: string): Promise<Record<string, unknown>>;
  listStaff(): Promise<{ staff: Array<{ id: string; label: string; role: "viewer" | "analyst" | "operator"; createdAt: string; revokedAt: string | null }> }>;
  createStaff(label: string, role: "viewer" | "analyst" | "operator"): Promise<{ staff: Record<string, unknown>; apiKey: string; keyShownOnce: true }>;
  rotateStaff(staffId: string): Promise<{ id: string; apiKey: string; keyShownOnce: true }>;
  revokeStaff(staffId: string): Promise<{ id: string; revoked: true }>;
  requestFullRefund(orderId: string): Promise<Record<string, unknown>>;
  listRefunds(): Promise<{ refunds: Record<string, unknown>[] }>;
  verifyRefund(refundId: string, transactionHash: string, merchantAuthorization: string): Promise<Record<string, unknown>>;
}
export function createProductionMerchantClient(options: {
  apiOrigin: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}): ProductionMerchantClient;
