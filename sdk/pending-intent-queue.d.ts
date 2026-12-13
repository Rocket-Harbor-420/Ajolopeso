import type { Address } from "./network-types.js";

export interface PendingPaymentIntent {
  id: `0x${string}`;
  payload: string;
  state: "pending";
  verification: "unverified";
  receivedAt: string;
  expiresAt: number;
  chainId: number;
  token: Address;
  payer: Address;
  recipient: Address;
  amountAtomic: string;
  orderNonce: string;
  orderHash: `0x${string}`;
}

export interface QueueOptions {
  indexedDBImpl?: IDBFactory;
  now?: number;
}

export declare function enqueuePaymentIntent(input: string | { transportPayload: string }, options?: QueueOptions & { cryptoImpl?: Crypto }): Promise<PendingPaymentIntent & { duplicate: boolean }>;
export declare function listPendingPaymentIntents(options?: QueueOptions & { includeExpired?: boolean }): Promise<Array<PendingPaymentIntent & { expired: boolean }>>;
export declare function removePendingPaymentIntent(id: string, options?: Pick<QueueOptions, "indexedDBImpl">): Promise<boolean>;
