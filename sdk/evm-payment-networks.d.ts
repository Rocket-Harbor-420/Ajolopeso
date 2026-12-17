import type { EvmNetworkRegistry, EvmPaymentNetwork } from "./network-types.js";

export declare const EVM_PRODUCTION_NETWORKS: EvmNetworkRegistry;
export declare const EVM_ARC_PRODUCTION_NETWORK: EvmPaymentNetwork;
export declare function getProductionPaymentNetworks(options?: { arcEnabled?: boolean }): EvmNetworkRegistry;
export declare const EVM_PAYMENT_NETWORKS: EvmNetworkRegistry;
export declare function getEvmPaymentNetwork(chainId: number | bigint | string, networks?: EvmNetworkRegistry): EvmPaymentNetwork;
export declare function isTokenAllowedForNetwork(tokenAddress: string, network: EvmPaymentNetwork): boolean;
