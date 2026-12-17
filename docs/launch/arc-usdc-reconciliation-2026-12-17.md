# Revisión de recibos USDC en Arc · 17 diciembre 2026

El SDK incluye un inspector de solo lectura para Arc Mainnet (5042) y Arc Testnet (5042002). No habilita cobros, firma mensajes ni transmite transacciones. Un recibo observado requiere revisión y asociación independiente a una orden antes de cualquier acreditación.

## Uso

```sh
node scripts/inspect-arc-usdc-receipt.mjs arc 0xTRANSACTION_HASH
node scripts/inspect-arc-usdc-receipt.mjs arc-testnet 0xTRANSACTION_HASH
```

Los RPC públicos son los predeterminados. Para usar un proveedor propio, configura `ARC_MAINNET_RPC_URL` o `ARC_TESTNET_RPC_URL` en el entorno seguro. Las URLs y errores del proveedor no se imprimen. El resultado conserva las cantidades enteras de 18 decimales y su representación decimal exacta.

## Criterio de lectura

Según la documentación de Arc, un envío ERC-20 genera un evento del contrato USDC de 6 decimales y un evento del sistema de 18 decimales. El inspector usa únicamente el emisor del sistema para evitar duplicación y clasifica emisiones y quemas por separado. El gas no aparece en estos eventos. Los recibos históricos de testnet anteriores a Zero5 pueden usar eventos distintos y quedan fuera de este lector.

Se comprueban el identificador de red, el hash del recibo, su estado y el bloque canónico. Se consulta la altura finalizada antes de informar una observación. Una única fuente RPC no acredita independencia de proveedores, titularidad del pagador ni coincidencia con una orden. El resultado no modifica el libro de comercios.

## Evidencia de lectura

El 17 de diciembre de 2026 se consultó el RPC público de Arc Mainnet y se inspeccionó el [recibo público de muestra](https://explorer.arc.io/tx/0x387a007076b6263d993ca60b17fc4d694e6ba7294a9ac687a1adc17fe845c176). El lector observó un evento del sistema de 777.74345 USDC en el bloque 36749503 y devolvió `credited=false`. Es una transacción pública ajena usada para comprobar la lectura, sin atribución al proyecto ni ingreso registrado. La consulta de una sola fuente no acredita una operación comercial de Ajolopeso.

## Activación comercial pendiente

Para incorporar Arc a los pagos comerciales se necesitan un adaptador de órdenes y firma específico, validación con proveedores independientes, política de finalidad y reintentos, migraciones de la base, interfaz de comisiones en USDC, pruebas con recibos reales, monitoreo y aprobación operativa. Base sigue siendo la primera red comercial configurada.

Fuentes consultadas el 17 de diciembre de 2026

- [Redes y conexiones de Arc](https://docs.arc.io/arc/references/connect-to-arc)
- [Eventos de USDC en Arc](https://docs.arc.io/arc/references/usdc-system-events)
