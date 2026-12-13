import type { Address } from "./network-types.js";

export interface TrustedOfflineIntentOrder {
  id: string;
  status: "pending";
  chainId: number | string | bigint;
  tokenAddress: Address;
  recipient: Address;
  amountAtomic: string | bigint;
  orderNonce: string | bigint;
  orderHash: `0x${string}`;
  expiresAt: string | number | bigint;
  payer?: Address | null;
}

export interface OfflineIntentClaim {
  orderId: string;
  token: Address;
  payer: Address;
  orderNonce: string;
  orderHash: `0x${string}`;
  expiresAt: string;
  intentDigest: `0x${string}`;
}

export declare const ARBITRUM_SEPOLIA_CHAIN_ID: 421614;
/** Verifies authorization only. A successful result remains pending and is not proof of payment. */
export declare function verifyOfflinePaymentIntent(options: {
  payload: string;
  orderId: string;
  loadOrder(orderId: string): Promise<TrustedOfflineIntentOrder | null>;
  claimIntentNonce(claim: OfflineIntentClaim): Promise<boolean>;
  now?: number;
}): Promise<{
  state: "pending";
  signatureVerified: true;
  paymentSettled: false;
  orderId: string;
  chainId: 421614;
  token: Address;
  payer: Address;
  recipient: Address;
  amountAtomic: string;
  orderNonce: string;
  orderHash: `0x${string}`;
  expiresAt: string;
}>;
