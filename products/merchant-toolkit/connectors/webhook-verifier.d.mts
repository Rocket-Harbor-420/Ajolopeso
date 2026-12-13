export type EvmAddress = `0x${string}`;

export interface ConfirmedOrderWebhook {
  id: string;
  type: "order.confirmed";
  createdAt: string;
  data: {
    status: "confirmed";
    orderId: string;
    chainId: number;
    tokenAddress: EvmAddress;
    recipient: EvmAddress;
    amountAtomic: string;
    transactionHash: `0x${string}`;
    confirmedBlock: string;
  };
}

export type WebhookHeaders = Headers | Record<string, string | string[] | undefined>;

export declare function verifyAjolopesoWebhook(options: {
  headers: WebhookHeaders;
  rawBody: Uint8Array;
  secret: string;
  now?: number;
  toleranceSeconds?: number;
}): ConfirmedOrderWebhook;
