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
  paymentMethod?: "direct" | "base-invoice-router";
  /** Required for router orders. Pin these values from the verified deployment. */
  routerAddress?: EvmAddress | null;
  routerTreasury?: EvmAddress | null;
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
  paymentMethod?: "base-invoice-router";
  routerAddress?: EvmAddress;
  /** Unsigned call for the invoice manager. Review and submit through its wallet. */
  managerRegistration?: { to: EvmAddress; data: `0x${string}`; value: "0x0"; chainId: 8453 };
  registrationNote?: string;
}

export interface AjolopesoApiError extends Error {
  status: number;
  code: string;
}

export declare function createAjolopesoCheckout(options: CreateAjolopesoCheckoutOptions): Promise<AjolopesoCheckoutOrder>;
