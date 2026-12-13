import type { EvmNetworkRegistry } from "./network-types.js";

export declare const EVM_TESTNETS: EvmNetworkRegistry;
export declare function getEvmTestnet(chainId: number | bigint | string): EvmNetworkRegistry[number];
