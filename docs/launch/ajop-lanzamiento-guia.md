# Guía de operación y lanzamiento de AJOP

21 de diciembre de 2026 · José Roberto de la Vega Arvizu

[English operating mandate](../operations/operating-role.en.md)

Ajolopeso opera como proyecto institucional activo de pagos y desarrollo comercial. El coordinador de lanzamiento tiene creación finalizada en Base Mainnet (8453), en `0x163665C04D4355dB1424D480e19417a0Ac97f2AB`. Consulta el [recibo de creación](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) y la [lectura finalizada](ajop-listing-chain-snapshot-20261221-followup.json). En esa lectura los campos de token, venta, liquidez, presupuesto y cobros estaban en cero.

## Distribución diseñada

El máximo aprobado es 42 000 000 000 000 AJOP. El diseño asigna 5 % libre al operador tras la emisión, 5 % a una bóveda del equipo y 90 % a emisión progresiva mediante compras. La tasa de diseño es 100 AJOP por USDC. Consulta [tokenomics](../tokenomics-es.md) para condiciones de liberación, gobierno y liquidez.

## Verificación de hitos

1. Contrastar red, código, dirección del coordinador y permisos con la [evidencia fechada](ajop-listing-chain-snapshot-20261221-followup.json).
2. Verificar por separado la transacción de emisión, dirección del token, suministro y asignaciones efectivas.
3. Verificar apertura de venta, condiciones, destinatarios, movimientos de tesorería e inventario de liquidez antes de comunicar disponibilidad.
4. Para publicar capitalización de mercado, registrar precio observado, par, liquidez, oferta circulante, fuente y hora. Los USD 240 000 comunicados por el equipo siguen pendientes de corroboración.
5. Conciliar ingresos externos con su comprobante, origen, restricciones y liquidación. Registrar por separado las operaciones financiadas por el proyecto.

El despliegue del coordinador acredita ese contrato. La emisión, venta, liquidez y listados requieren evidencias propias. No se garantiza precio, redención, rendimiento ni listado. Consulta el [mandato operativo](../operations/operating-role.md) y el [estado de producción](production-operation-status-2026-12-20.md).
