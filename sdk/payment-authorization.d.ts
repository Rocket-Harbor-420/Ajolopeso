export interface PaymentAuthorizationOrder {
  id: string;
  chainId: number;
  tokenAddress: `0x${string}`;
  recipient: `0x${string}`;
  amountAtomic: string;
  orderHash: `0x${string}`;
}
export function paymentAuthorizationMessage(order: PaymentAuthorizationOrder, transactionHash: `0x${string}`): string;
export function requestPaymentAuthorization(provider: { request(args: { method: string; params?: string[] }): Promise<unknown> },
  order: PaymentAuthorizationOrder, transactionHash: `0x${string}`): Promise<`0x${string}`>;
