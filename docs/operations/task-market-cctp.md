# Preparación de USDC hacia Base / USDC preparation to Base

La herramienta prepara llamadas **sin firmar** para trasladar USDC nativo desde Ethereum, Arbitrum o Polygon PoS a una dirección explícita en Base. Usa CCTP V2 estándar. No envía transacciones ni compra AJOP. No todos los tokens llamados USDC son USDC nativo.

The tool prepares **unsigned** calls to move native USDC from Ethereum, Arbitrum or Polygon PoS to an explicit Base recipient using standard CCTP V2. It does not broadcast transactions or purchase AJOP. Bridged tokens with similar names are not supported.

## Uso / Usage

Desde la raíz del repositorio / From the repository root

~~~sh
node agents/task-market/prepare-cctp.mjs --source arbitrum --sender SOURCE_ADDRESS --recipient BASE_ADDRESS --amount 10 --max-fee 0.01 --rpc https://arb1.arbitrum.io/rpc
~~~

Sustituye las direcciones y revisa el máximo de comisión antes de usar el resultado. El importe y la comisión se expresan en USDC con hasta seis decimales. Para evitar incluir credenciales en el historial del shell, se puede proporcionar el RPC HTTPS mediante la variable de entorno `AJOP_SOURCE_RPC` y omitir `--rpc`. Usa un proveedor de confianza. La salida incluye direcciones públicas y datos de llamadas, nunca claves.

Replace the addresses and review the fee cap before using the output. Amounts and fees are in USDC with up to six decimals. To keep RPC credentials out of shell history, set `AJOP_SOURCE_RPC` in the environment and omit `--rpc`. Use a trusted provider. Output contains public addresses and call data, never keys.

## Qué sucede / What happens

1. La herramienta comprueba la red, el código de los contratos, los decimales, el saldo, el permiso y el mensajero remoto en un bloque finalizado. Consulta la tarifa estándar de Circle. Una respuesta válida no garantiza que la transacción vaya a ejecutarse.
2. Revisa en la cartera la red, el destinatario de Base, la cantidad, el permiso y el límite de tarifa. Si aparece un reinicio de permiso, debe preceder a la aprobación exacta. Un permiso preexistente superior al importe se conserva y se informa en `observedAllowanceAtomic`.
3. La llamada de origen quema USDC de forma irreversible. Se necesita gas en origen. Obtén la atestación de Circle para la transacción confirmada y ejecuta `receiveMessage` en Base con el mensaje y la atestación verificados. Se necesita ETH en Base para gas. Consulta la guía oficial antes de firmar. Si hay un fallo tras la quema, conserva el hash de origen y sigue la guía de recuperación de Circle.
4. Comprueba el saldo recibido en Base. La cotización de AJOP y la publicación de una tarea son pasos separados. La subasta con custodia necesita su propio despliegue verificado. Esta herramienta no garantiza tipos de cambio, tiempos ni cobro.

1. The tool checks chain ID, contract code, decimals, balance, allowance and remote messenger at a finalized block. It queries Circle's standard fee. A valid response cannot guarantee execution.
2. Review the network, Base recipient, amount, approval and fee cap in your wallet. If a reset is provided, execute it before the exact approval. An existing larger allowance is retained and reported in `observedAllowanceAtomic`.
3. The source call irreversibly burns USDC and requires source gas. Retrieve the Circle attestation for the confirmed transaction and submit the verified message and attestation to `receiveMessage` on Base. Base ETH is needed for gas. Follow Circle's guide before signing. If completion fails after the burn, retain the source hash and follow Circle's recovery instructions.
4. Verify the Base balance. AJOP quoting and task publication are separate steps. Escrow auctions require their own verified deployment. Exchange rates, timing and payment are not guaranteed.

## Fuentes / Sources

- [Circle native USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- [Circle CCTP contract addresses](https://developers.circle.com/cctp/references/contract-addresses)
- [Circle CCTP interfaces](https://developers.circle.com/cctp/references/contract-interfaces)
- [Circle CCTP technical guide](https://developers.circle.com/cctp/references/technical-guide)
