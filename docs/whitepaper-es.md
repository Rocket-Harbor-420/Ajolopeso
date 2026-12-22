# Ajolopeso · pagos digitales verificables

Versión 3 · 22 de diciembre de 2026

Creador y director del proyecto José Roberto de la Vega Arvizu

## Propósito

Ajolopeso desarrolla herramientas para que comercios e integradores relacionen transferencias de activos digitales con pedidos. El comercio define el importe, activo, red y destinatario. La persona autoriza el pago desde su cartera. El sistema contrasta el recibo de la red con el pedido y comprueba su confirmación antes de conciliarlo.

La conciliación permite investigar pagos pendientes y evitar acreditar dos veces una misma transferencia. La decisión comercial sobre la entrega corresponde al comercio.

## Producto y operación

El proyecto opera de forma institucional bajo la dirección de su creador. Mantiene herramientas de API, SDK y verificación, documentación e integraciones para comercios. La [demostración pública](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) utiliza una red de pruebas. La API comercial Base/USDC publicada mantiene pausada la recepción general. El flujo comercial completo requiere activar los controles autorizados y conciliar un pago real.

La arquitectura separa la orden, la transferencia en la red y la comprobación del recibo. La verificación compara red, activo, destinatario, importe y estado de confirmación. La integración debe conservar el identificador de la orden y evitar la entrega duplicada. Consulta el [estado operativo](launch/production-operation-status-2026-12-20.md) y el [mandato](operations/operating-role.md).

## AJOP y distribución

AJOP está desplegado en Base Mainnet, cadena 8453, en [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B). El [lanzamiento](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) creó el token y la venta. El coordinador anterior 0x163665C04D4355dB1424d480e19417a0Ac97f2AB es histórico. En la [lectura de Base](launch/ajop-market-evidence-20261222.json), la venta estaba abierta y el contador de USDC recibidos era cero. El proveedor principal marcó el bloque como finalizado y el segundo coincidió en hash y estado, aunque reportaba una cabecera finalizada anterior.

El máximo es 42 000 000 000 000 AJOP. El diseño asigna 5 % al operador, 5 % a una bóveda del equipo liberable cuando se complete la distribución y 90 % a emisión progresiva mediante compras.

El contrato fija 100 AJOP por USDC. La venta desplegada distribuye USDC en 50 % retenido en la bóveda sin vía de retiro, 25 % al destinatario del equipo y 25 % al presupuesto sujeto a gobierno. La propuesta de compras DAO con 100 % a tesorería carece de una ruta separada en esta venta.

El contrato de presupuesto utiliza votación de siete días, dos días de demora y 1 % de cuórum. Los participantes pueden bloquear AJOP durante 365 días sin recompensa. Cada desembolso requiere votos y bloqueo suficientes, además de saldo disponible. El sistema desplegado no aporta liquidez automáticamente. Un mercado secundario requiere inventario y una operación autorizada por separado. DEX Screener no devolvió pares de Base para AJOP en la consulta registrada.

Consulta los [parámetros y riesgos](tokenomics-es.md) y el [coordinador](../src/launch/AjopDirectLaunchCoordinator.sol).

## Mercado y financiación

El equipo comunicó USD 240 000 de capitalización. La cifra permanece sin corroborar mediante precio observado y oferta circulante. El máximo multiplicado por la tasa de diseño produce una valoración totalmente diluida teórica de 420 000 000 000 USDC. Ninguna de estas cifras representa fondos recibidos.

El modelo comercial contempla integración, conciliación y soporte, además de financiación externa sujeta a las condiciones de cada contraparte. Solo los pagos externos liquidados y conciliados se registran como fondos recibidos. El proyecto busca relaciones con comercios y plataformas de activos digitales. Cada listado exige confirmación de la plataforma correspondiente.

## Riesgos y próximos pasos

Los contratos pueden contener errores y las transacciones pueden ser irreversibles. La liquidez depende del inventario y del mercado. No se garantiza precio, paridad, recompra, rendimiento ni listado. Las condiciones jurídicas y fiscales deben evaluarse en cada jurisdicción.

El siguiente hito es verificar demanda independiente, condiciones de liquidez y conciliación de pagos externos. El operador conserva el control de firmas y recuperación.

[English version](whitepaper-en.md) · [Repositorio público](https://github.com/Rocket-Harbor-420/Ajolopeso) · [Sitio institucional](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)

Este documento describe el proyecto y sus planes. No constituye una oferta de inversión ni de venta de AJOP.
