export declare class AjolopesoPay extends HTMLElement {
  static readonly observedAttributes: readonly string[];
  constructor();
  pay(): Promise<void>;
  renderDetails(): void;
}

export interface PaymentSubmittedEventDetail {
  chainId: number;
  orderId: string;
  token: string;
  recipient: string;
  amountAtomic: string;
  symbol: string;
  transactionHash: `0x${string}`;
}

export declare function encodeTransfer(recipient: string, amountAtomic: bigint): `0x${string}`;
export declare function fromAtomicAmount(value: string | bigint, decimals: number): string;
export declare function isAddress(value: unknown): value is `0x${string}`;
export declare function toAtomicAmount(value: string | number, decimals: number): bigint;
export declare const ARBITRUM_SEPOLIA_CHAIN_ID: 421614;
