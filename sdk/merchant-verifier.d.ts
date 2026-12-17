import type { Address, EvmNetworkRegistry } from "./network-types.js";

export interface TrustedPaymentOrder {
  id: string;
  status: "pending";
  chainId: number;
  tokenAddress: Address;
  recipient: Address;
  amountAtomic: string;
  orderHash?: `0x${string}`;
  createdAt?: string | null;
  payer?: Address | null;
  expectedPayer?: Address | null;
  expiresAt?: string | null;
  submittedTransactionHash?: `0x${string}` | null;
}

export interface ClaimedTransaction {
  transactionHash: `0x${string}`;
  orderId: string;
  blockNumber: string;
  payer: Address;
  /** Set only after verifying a production transaction was included within the order window. */
  allowExpired?: boolean;
}

export interface JsonRpcResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type JsonRpcFetch = (url: string, init: {
  method: "POST";
  headers: { "content-type": "application/json" };
  body: string;
}) => Promise<JsonRpcResponse>;

export type PendingFinalityStatus =
  | "canonicality_pending"
  | "awaiting_finality"
  | "confirmations_pending"
  | "rpc_disagreement";

export interface PendingPaymentVerification {
  state: "pending";
  orderId: string;
  transactionHash: `0x${string}`;
  confirmations?: number;
  requiredConfirmations?: number;
  finalityStatus?: PendingFinalityStatus;
}

export interface ConfirmedPaymentVerification {
  state: "confirmed";
  orderId: string;
  transactionHash: `0x${string}`;
  chainId: number;
  networkName: string;
  token: Address;
  payer: Address;
  recipient: Address;
  amountAtomic: string;
  blockNumber: string;
  confirmations: number;
  finalityStatus?: "finalized";
}

export type PaymentVerification = PendingPaymentVerification | ConfirmedPaymentVerification;

export interface VerifyAjopPaymentOptions {
  /** HTTPS endpoint for testnet; at least two different HTTPS origins for production verification. */
  rpcUrl: string | readonly string[];
  orderId: string;
  transactionHash: `0x${string}`;
  /** EIP-191 signature by the sending EOA, required for production transfers. */
  payerAuthorization?: `0x${string}`;
  loadOrder(orderId: string): Promise<TrustedPaymentOrder | null>;
  /** Must atomically prevent one transaction hash from confirming multiple orders. */
  claimTxHash(transaction: ClaimedTransaction): Promise<boolean>;
  minConfirmations?: number;
  fetchImpl?: JsonRpcFetch;
  networkRegistry?: EvmNetworkRegistry;
}

export declare const ARBITRUM_SEPOLIA_CHAIN_ID: bigint;
export declare const TRANSFER_TOPIC: `0x${string}`;
export declare function verifyAjopPayment(options: VerifyAjopPaymentOptions): Promise<PaymentVerification>;
export declare function verifyAjopBaseUsdcPayment(options: Omit<VerifyAjopPaymentOptions, "networkRegistry">): Promise<PaymentVerification>;
