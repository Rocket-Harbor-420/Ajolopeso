export type Address = `0x${string}`;

export interface EvmToken {
  readonly symbol: string;
  readonly address: Address;
  readonly decimals: number;
}

export interface EvmPaymentNetwork {
  readonly chainId: number;
  readonly name: string;
  readonly environment?: "testnet" | "production";
  readonly tokens?: Readonly<Record<string, EvmToken>>;
}

export type EvmNetworkRegistry = Readonly<Record<number, EvmPaymentNetwork>>;
