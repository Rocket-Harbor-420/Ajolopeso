export const ARC_USDC_SYSTEM_EMITTER: string;
export const ARC_USDC_ERC20: string;
export interface ArcUsdcTransfer {
  logIndex: string;
  from: string;
  to: string;
  amountAtomic18: string;
  amountUsdc: string;
  kind: "transfer" | "mint" | "burn";
}
export function decodeArcUsdcTransfers(logs: unknown[], transactionHash: string): ArcUsdcTransfer[];
export function assertArcUsdcSystemPayment(logs: unknown[], transactionHash: string, payment: {
  payer: string; recipient: string; amountAtomic6: bigint | string;
}): void;
export function inspectArcUsdcReceipt(options: {
  rpcUrl: string;
  chainId: 5042 | 5042002;
  transactionHash: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  state: "not_found" | "canonicality_pending" | "finality_pending" | "observed_finalized";
  chainId: number;
  transactionHash: string;
  blockNumber?: string;
  blockHash?: string;
  transfers?: ArcUsdcTransfer[];
  credited?: false;
}>;
