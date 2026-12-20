import type { EIP1193Provider } from "viem";
import type { AjopSaleManifest } from "./ajop-sale-checkout.js";
export function parseSaleAmount(value: string, decimals: number, lot?: bigint): bigint;
export function mountAjopSaleCheckout(root: Element, options: {
  manifest: AjopSaleManifest;
  provider?: EIP1193Provider;
}): () => void;
