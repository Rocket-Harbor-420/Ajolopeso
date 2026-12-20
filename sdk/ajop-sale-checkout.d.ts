import type { PublicClient, Address, Hex } from "viem";
export const BASE_USDC: Address;
export interface RuntimeEntry { address: Address; runtimeKeccak256: Hex }
export interface AjopSaleManifest {
  chainId: 8453;
  sale: RuntimeEntry;
  usdtAdapter?: RuntimeEntry;
  usdt?: Address;
  router?: RuntimeEntry;
}
export interface PurchaseRequest { to: Address; data: Hex }
export function prepareAjopPurchase(options: {
  client: PublicClient; manifest: AjopSaleManifest; buyer: Address; asset: "USDC" | "USDT";
  ajopAmount: bigint; maxUsdtIn?: bigint; deadline?: bigint;
}): Promise<{
  chainId: 8453; account: Address; asset: "USDC" | "USDT"; token: Address;
  ajopAmount: bigint; usdcCost: bigint; paymentLimit: bigint; blockNumber: bigint;
  transactions: PurchaseRequest[];
}>;
