export type EvmAddress = `0x${string}`;
export type OrderStatus = "pending" | "confirmed" | "expired" | "cancelled";

export interface CreateAjolopesoCheckoutOptions {
  /** Merchant API HTTPS origin. Keep the API key on this trusted server. */
  apiOrigin: string;
  merchantApiKey: string;
  /** HTTPS checkout origin shown to the buyer. */
  checkoutOrigin: string;
  /** Positive integer in USDC base units (6 decimals); for example, 1 USDC = "1000000". */
  amountAtomic: string;
  /** Stable per-commerce-order key; never include customer data. */
  idempotencyKey: string;
  expectedPayer?: EvmAddress | null;
  ttlSeconds?: number;
  fetchImpl?: (url: URL, init: RequestInit) => Promise<Response>;
}

export interface AjolopesoCheckoutOrder {
  orderId: string;
  status: OrderStatus;
  amountAtomic: string;
  chainId: 8453;
  tokenAddress: EvmAddress;
  expiresAt: string;
  replayed: boolean;
  /** Null unless the order is pending. This URL contains an order-scoped buyer token. */
  checkoutUrl: string | null;
}

export interface AjolopesoApiError extends Error {
  status: number;
  code: string;
}

export declare function createAjolopesoCheckout(options: CreateAjolopesoCheckoutOptions): Promise<AjolopesoCheckoutOrder>;
