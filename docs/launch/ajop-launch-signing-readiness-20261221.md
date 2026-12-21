# AJOP · preflight de emisión para revisión del operador

La simulación cubre los componentes actuales. La [revisión de la ruta DAO](ajop-dao-purchase-gap-20261221.md) identifica que la venta actual carece de una compra DAO con 100 % del USDC a tesorería. El operador debe decidir si esa función queda fuera de la primera versión o si se prepara un nuevo despliegue antes de firmar.

Observación 2026-12-21T02:03:44.061Z. Estado **simulado, sin firma ni difusión**. Caduca 2026-12-21T02:08:44.061Z. La autorización de configuración está en [ajop-launch-approved-20261221.json](ajop-launch-approved-20261221.json).

## Comprobación

Dos RPC independientes de Base coincidieron en el bloque finalizado `73135699` y el nonce `10`. La simulación de `launch` estimó 5248658 unidades de gas en ambos proveedores. El techo estimado con las tarifas observadas fue 0.000069431755251829 ETH. El saldo observado cubría esa estimación. Las tarifas y el nonce pueden cambiar.

- Red Base Mainnet, chain ID 8453.
- Coordinador `0x163665C04D4355dB1424d480e19417a0Ac97f2AB`.
- Firmante previsto `0x556cA364EA9512fca9E501349630EfF15f16B9a9`.
- Valor de la llamada `0` ETH, con costes de gas de red.
- Hash Keccak de los datos de llamada `0x9c1173797c2f6c469535691e9008cccdf5e9a3645330af9352840df7a5115083`.
- La llamada crea el token y sus componentes. La distribución inicial se rige por la configuración aprobada. La apertura comercial y la liquidez se verifican por separado.

## Revisión y firma

1. Ejecutar de nuevo el preflight si venció, cambió el estado, el nonce o las tarifas. Comprobar ambos proveedores, el hash de código y las direcciones beneficiarias frente a la configuración aprobada.
2. El operador revisa en su dispositivo físico la red, destino, datos decodificados, importe y comisión antes de firmar. Si la pantalla no permite verificar la operación, detener esa firma y resolver la visualización.
3. Después de una firma y difusión efectivas, verificar el recibo finalizado y el evento `Launched` con el [exportador](ajop-listing-chain-evidence.md). Comprobar código, roles y estado de venta. Usar la dirección real del token para las solicitudes.
4. Mantener la venta pausada hasta resolver los requisitos de liquidez y operación aplicables. La emisión por sí sola no crea un mercado ni confirma ingresos.

Para reproducir la simulación sin firmar, configurar `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` con dos orígenes HTTPS de Base distintos y ejecutar

```sh
node scripts/preflight-ajop-coordinator-launch.mjs docs/launch/ajop-launch-approved-20261221.json docs/launch/coordinator-finalized-20261220.json
```

El resultado contiene una transacción sin firmar. Se conserva una copia local de revisión en `.local-ops/ajop-launch-preflight-followup-20261221.json`. No introducir claves ni frases de recuperación en el script.
