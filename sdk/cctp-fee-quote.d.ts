export const CCTP_DOMAINS: Readonly<{ ethereum: 0; arbitrum: 3; base: 6; polygon: 7; arc: 26 }>;
export type CctpNetwork = keyof typeof CCTP_DOMAINS;
export function quoteCctpUsdcFees(options: {
  source: CctpNetwork;
  destination: CctpNetwork;
  amountUsdc: string;
  environment?: 'mainnet' | 'testnet';
  fetchImpl?: typeof fetch;
}): Promise<{
  source: CctpNetwork; destination: CctpNetwork; environment: 'mainnet' | 'testnet';
  amountAtomic: string;
  quotes: Array<{ finalityThreshold: number; minimumFeeBps: string; estimatedFeeAtomic: string }>;
  observedAt: string; sourceUrl: string; transactionCreated: false; credited: false; excludes: string[];
}>;
