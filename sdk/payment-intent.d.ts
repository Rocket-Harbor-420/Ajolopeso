import type { Address } from "./network-types.js";

export interface PaymentIntentInput {
  token: Address;
  payer: Address;
  recipient: Address;
  amountAtomic: string | bigint;
  orderNonce: string | bigint;
  expiresAt: string | bigint;
  orderHash: `0x${string}`;
}

export interface PaymentIntentTypedData {
  domain: { name: "AjolopesoPaymentIntent"; version: "1"; chainId: 421614; verifyingContract: Address };
  types: {
    EIP712Domain: Array<{ name: string; type: string }>;
    PaymentIntent: Array<{ name: string; type: string }>;
  };
  primaryType: "PaymentIntent";
  message: { payer: Address; recipient: Address; amount: string; orderNonce: string; expiresAt: string; orderHash: `0x${string}` };
}

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export interface DecodedPaymentIntent {
  version: 1;
  type: "ajolopeso.payment-intent";
  state: "pending";
  chainId: 421614;
  token: Address;
  typedData: PaymentIntentTypedData;
  signature: `0x${string}`;
}

export declare const ARBITRUM_SEPOLIA_CHAIN_ID: 421614;
export declare function createPaymentIntentTypedData(input: PaymentIntentInput): PaymentIntentTypedData;
export declare function signPaymentIntent(provider: Eip1193Provider, typedData: PaymentIntentTypedData): Promise<`0x${string}`>;
export declare function encodePaymentIntentForTransport(input: { token: Address; typedData: PaymentIntentTypedData; signature: `0x${string}` }): string;
export declare function decodePaymentIntentFromTransport(payload: string, options?: { now?: number }): DecodedPaymentIntent;
