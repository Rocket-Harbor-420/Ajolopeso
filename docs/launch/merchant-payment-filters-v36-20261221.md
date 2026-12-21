# Filtros de conciliación publicados · versión 36 · 21 de diciembre de 2026

El panel de comercios permite filtrar y exportar órdenes por estado de pago, incluidos revisión, vencimiento y devoluciones. La API conserva el filtro de estado anterior. Las exportaciones incluyen el estado de pago y el identificador de devolución únicamente cuando esta se ha verificado. El SDK y la CLI incorporan consultas y exportaciones de solo lectura.

## Evidencia

- Código integrado en [PR 162](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/162), commit `c358f11d8add7bd1f226d0a741ed8215ae98eed2`.
- Sites versión 36, fuente `9a6a9cb3d8546175099c429ca4da85e0e2360dfd`, despliegue `appgdep_6b289706c3e08191a98ccef5a3689192` con estado `succeeded`.
- [Panel publicado](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/merchant) y [OpenAPI](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/openapi.json) respondieron HTTP 200 y contienen los filtros y estados de devolución.
- [Disponibilidad](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz) respondió HTTP 200, Base 8453, USDC, base de datos y controles saludables, dos comprobaciones RPC saludables. `paymentsPaused=true`, `paymentIntakeOpen=false` y `transactionsSent=false`.
- Pasaron 80 pruebas locales del Worker del repositorio, 6 del SDK y CLI y 74 del Worker de Sites. La compilación de Sites y los controles de integración pasaron.

## Alcance de la verificación

La lectura pública comprueba la presencia de la interfaz y el contrato de la API. Las pruebas locales incluyen aislamiento entre comercios y estados de devolución. No se consultaron órdenes privadas ni se firmaron o transmitieron pagos en esta publicación. La recepción general sigue pausada. Quedan pendientes el piloto con un pagador autorizado financiado, la conciliación de una transacción real y la recuperación independiente del operador.
