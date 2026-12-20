# Arc USDC receipt adapter / Adaptador de recibos USDC en Arc

## Español

Adaptador de solo lectura para comparar recibos ERC-20 de USDC en Arc con un pedido esperado. Reutiliza el verificador EVM de Ajolopeso. Fija la dirección ERC-20 y seis decimales y comprueba el identificador de red. No firma ni transmite transacciones.

Requiere Node.js 18 o posterior y un endpoint RPC de la red elegida. Ejemplo con valores que debes sustituir por los de tu pedido.

```text
node verify-arc-usdc.mjs --network testnet --rpc https://rpc.testnet.arc.io --tx 0xHASH --recipient 0xDESTINO --amount 2.50 --confirmations 2
node --test verify-arc-usdc.test.mjs
```

El adaptador cubre eventos del contrato ERC-20 de USDC. Los envíos nativos usan otro emisor y quedan fuera de este adaptador. Arc puede emitir dos eventos para una transferencia ERC-20, por lo que no se suman ambos. La política de confirmaciones debe definirse por el comercio. Guarda la evidencia y revisa duplicados entre pedidos antes de entregar.

## English

Read-only adapter for comparing Arc USDC ERC-20 receipts with an expected order. It reuses Ajolopeso's EVM verifier, pins the ERC-20 contract and six decimals, and checks the chain ID. It never signs or broadcasts transactions.

Requires Node.js 18 or later and an RPC endpoint for the selected network. Replace the example values with your order details.

```text
node verify-arc-usdc.mjs --network testnet --rpc https://rpc.testnet.arc.io --tx 0xHASH --recipient 0xRECIPIENT --amount 2.50 --confirmations 2
node --test verify-arc-usdc.test.mjs
```

This adapter covers the USDC ERC-20 interface. Native sends use a different emitter and are outside its scope. Arc can emit two events for an ERC-20 transfer, so the adapter does not sum both. Merchants must define a confirmation policy and check for duplicates across orders before fulfillment.

## References / Referencias

- https://docs.arc.io/integrate/infrastructure/indexing-events
- https://developers.circle.com/pq-registry/references/supported-blockchains

Author / Autor: José Roberto de la Vega Arvizu
