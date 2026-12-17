export interface MerchantCheckoutOrder {
  id: string;
  status: "pending" | "confirmed" | "expired" | "cancelled";
  chainId: number;
  networkName: string | null;
  environment: "testnet" | "production";
  tokenAddress: `0x${string}`;
  tokenSymbol: string | null;
  tokenDecimals: number | null;
  recipient: `0x${string}`;
  amountAtomic: string;
  orderNonce: string;
  orderHash: `0x${string}`;
  expectedPayer: `0x${string}` | null;
  expiresAt: string;
  [extra: string]: unknown;
}

export interface MerchantCheckoutClient {
  getOrder(): Promise<MerchantCheckoutOrder & { paymentsPaused: boolean }>;
  submitTransaction(transactionHash: `0x${string}`, payerAuthorization?: `0x${string}`): Promise<Record<string, unknown>>;
}

export class MerchantCheckoutError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
}

export function createMerchantCheckoutClient(options: {
  apiBaseUrl: string;
  orderId: string;
  customerToken: string;
  fetchImpl?: typeof fetch;
}): MerchantCheckoutClient;
