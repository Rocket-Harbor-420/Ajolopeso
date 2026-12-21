# Ajolopeso · pagos digitales verificables

Versión 2 · 21 de diciembre de 2026

Creador y director del proyecto José Roberto de la Vega Arvizu

## Propósito

Ajolopeso desarrolla herramientas para que comercios e integradores relacionen transferencias de activos digitales con pedidos. El comercio define el importe, activo, red y destinatario. La persona autoriza el pago desde su cartera. El sistema contrasta el recibo de la red con el pedido y comprueba su confirmación antes de conciliarlo.

La conciliación permite investigar pagos pendientes y evitar acreditar dos veces una misma transferencia. La decisión comercial sobre la entrega corresponde al comercio.

## Producto y operación

El proyecto opera de forma institucional bajo la dirección de su creador. Mantiene herramientas de API, SDK y verificación, documentación e integraciones para comercios. La [demostración pública](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) utiliza una red de pruebas. La API comercial Base/USDC publicada mantiene pausada la recepción general. El flujo comercial completo requiere activar los controles autorizados y conciliar un pago real.

La arquitectura separa la orden, la transferencia en la red y la comprobación del recibo. La verificación compara red, activo, destinatario, importe y estado de confirmación. La integración debe conservar el identificador de la orden y evitar la entrega duplicada. Consulta el [estado operativo](launch/production-operation-status-2026-12-20.md) y el [mandato](operations/operating-role.md).

## AJOP y distribución

El coordinador de lanzamiento está desplegado en Base Mainnet, cadena 8453, en `0x163665C04D4355dB1424D480e19417a0Ac97f2AB`. Su [recibo de creación](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) acredita el coordinador. La [lectura finalizada del bloque 73137799](launch/ajop-listing-chain-snapshot-20261221-coinbase.json) registra los campos del token, venta, liquidez, presupuesto y cobros en cero. La emisión y apertura son operaciones posteriores.

El máximo aprobado es 42 000 000 000 000 AJOP. El diseño asigna 5 % transferible al operador tras la emisión, 5 % a una bóveda del equipo liberable al completarse la distribución pagada y 90 % a emisión progresiva mediante compras. La tasa de diseño es 100 AJOP por USDC. La venta comienza pausada y requiere una operación autorizada para abrirse.

La venta pública diseñada asigna 50 % del USDC a tesorería retenida, 25 % a liquidez y 25 % al presupuesto sujeto a gobierno. La propuesta para compras DAO destina 100 % a tesorería. La venta pública del código actual carece de una ruta separada para esas compras. El gobierno diseñado contempla siete días de votación, dos de demora y 1 % de cuórum. Los AJOP comprometidos para votar permanecen bloqueados 365 días sin recompensas. La liquidez requiere inventario AJOP separado. Consulta los [parámetros y riesgos económicos](tokenomics-es.md) y el [código del coordinador](../src/launch/AjopProgressiveLaunchCoordinator.sol).

## Mercado y financiación

El equipo comunicó USD 240 000 de capitalización. La cifra permanece sin corroborar mediante precio observado y oferta circulante. El máximo multiplicado por la tasa de diseño produce una valoración totalmente diluida teórica de 420 000 000 000 USDC. Ninguna de estas cifras representa fondos recibidos.

El modelo comercial contempla integración, conciliación y soporte, además de financiación externa sujeta a las condiciones de cada contraparte. Solo los pagos externos liquidados y conciliados se registran como fondos recibidos. El proyecto busca relaciones con comercios y plataformas de activos digitales. Cada listado exige confirmación de la plataforma correspondiente.

## Riesgos y próximos pasos

Los contratos pueden contener errores y las transacciones pueden ser irreversibles. La liquidez depende del inventario y del mercado. No se garantiza precio, paridad, recompra, rendimiento ni listado. Las condiciones jurídicas y fiscales deben evaluarse en cada jurisdicción.

El siguiente hito consiste en verificar la emisión autorizada, los contratos resultantes y sus roles. Después corresponde comprobar la apertura comercial, la liquidez y la conciliación de pagos reales. El operador conserva el control de firmas y recuperación.

[English version](whitepaper-en.md) · [Repositorio público](https://github.com/Rocket-Harbor-420/Ajolopeso) · [Sitio institucional](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)

Este documento describe el proyecto y sus planes. No constituye una oferta de inversión ni de venta de AJOP.
