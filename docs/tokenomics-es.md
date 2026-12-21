# AJOP · transparencia económica y estado de producción

Mandato vigente · [Operación comercial activa](operations/operating-role.md). Verifica emisión, asignaciones y mercado por separado.

[English version](tokenomics-en.md)

Actualización del 21 de diciembre de 2026. Proyecto creado por José Roberto de la Vega Arvizu. Este documento describe el diseño aprobado y el estado observado. No constituye una oferta de venta.

## Estado del despliegue

El coordinador de lanzamiento está desplegado en Base Mainnet, cadena 8453, en `0x163665C04D4355dB1424d480e19417a0Ac97f2AB`. Su [transacción de creación](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) tiene recibo exitoso. Dos proveedores contrastaron código y roles. El coordinador no es el token AJOP. En la [lectura finalizada documentada](launch/base-coordinator-finalized-20261220.json), los campos de token, venta, liquidez, presupuesto y cobros eran cero. La emisión y apertura requieren operaciones posteriores.

## Suministro y distribución previstos

| Destino | Cantidad máxima prevista | Condición |
| --- | ---: | --- |
| Operador | 2 100 000 000 000 AJOP | 5 % inicial transferible después de emitir |
| Equipo | 2 100 000 000 000 AJOP | 5 % inicial en bóveda, liberable al completarse la distribución pagada |
| Compras | 37 800 000 000 000 AJOP | 90 % emitido progresivamente mediante compras |
| Máximo absoluto | 42 000 000 000 000 AJOP | Límite del contrato diseñado |

La tasa de diseño es 100 AJOP por USDC. En compras públicas, el contrato previsto distribuye USDC en 50 % a tesorería retenida, 25 % a liquidez y 25 % al presupuesto sujeto a gobierno. La propuesta de compras DAO destina el 100 % del USDC a tesorería. La venta pública del código actual carece de una ruta separada para compras DAO. La porción retenida no tiene vía de retiro en la bóveda diseñada.

## Gobierno y liquidez

El diseño contempla siete días de votación, dos días de demora y 1 % de cuórum. El presupuesto utiliza AJOP comprometidos durante 365 días sin recompensa de staking. Cada desembolso requiere capacidad de voto suficiente conforme al contrato.

El gestor de liquidez necesita inventario AJOP aportado por separado para acompañar el USDC. La asignación libre del operador podría contribuir mediante una transferencia autorizada. La bóveda del equipo permanece bloqueada. Si falta inventario o el precio impide una aportación dentro de los límites, el USDC queda pendiente de reintento. No se garantiza un mercado ni un precio de reventa.

## Valoración y riesgos

El equipo reportó USD 240 000 como capitalización. No hay precio de mercado y oferta circulante corroborados para verificarla. A la tasa de diseño de 0.01 USDC por AJOP, el máximo implica una valoración totalmente diluida teórica de 420 000 000 000 USDC. Esta cifra no representa capital recibido ni capitalización observada. La diferencia entre ambas referencias requiere aclaración antes de presentar datos financieros a terceros.

Los contratos pueden tener errores y la liquidez puede ser insuficiente. El precio puede variar y las operaciones en cadena pueden ser irreversibles. La disponibilidad de redes, la custodia y las condiciones jurídicas requieren seguimiento. La publicación del coordinador no acredita una venta ni un listado de exchange.

## Fuentes

- [Estado operativo](launch/production-operation-status-2026-12-20.md)
- [Token progresivo](../src/tokens/AjolopesoProgressive.sol)
- [Coordinador](../src/launch/AjopProgressiveLaunchCoordinator.sol)
- [Gestor de liquidez](../src/launch/AjopLiquidityManager.sol)
- [Escenario económico](launch/ajop-progressive-economic-scenario-2026-12-20.md)
