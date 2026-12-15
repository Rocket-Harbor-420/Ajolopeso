import type { AjolopesoCheckoutOrder } from "./node-checkout.mjs";

interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount: number | null;
}
interface QueryClient {
  query(sql: string, values?: unknown[]): Promise<QueryResult>;
}
interface MerchantPool extends QueryClient {
  connect(): Promise<QueryClient & { release(): void }>;
}

export interface WooConnectorConfig {
  wooOrigin: string;
  wooKey: string;
  wooSecret: string;
  apiOrigin: string;
  checkoutOrigin: string;
  merchantApiKey: string;
  storeId: string;
  quote: "USD_USDC_1_TO_1";
  fetchImpl?: typeof fetch;
}

export declare function usdToUsdcAtomic(total: string, currency: string, quote: string): string;
export declare function createWooCheckout(options: {
  wooOrderId: number;
  config: WooConnectorConfig;
  pool: MerchantPool;
}): Promise<AjolopesoCheckoutOrder>;
export declare function queueWooPayment(options: {
  headers: Headers | Record<string, string | string[] | undefined>;
  rawBody: Uint8Array;
  secret: string;
  expectedRecipient: string;
  pool: MerchantPool;
  now?: number;
}): Promise<{ queued: true; orderId: string }>;
export declare function reconcileNextWooPayment(options: {
  config: WooConnectorConfig;
  pool: MerchantPool;
}): Promise<{ wooOrderId: number; transactionHash: string; alreadyPaid: boolean } | null>;
