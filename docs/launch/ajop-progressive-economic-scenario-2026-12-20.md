# AJOP · escenario económico de distribución completa

20 de diciembre de 2026. Cálculo reproducible de los parámetros candidatos. No es una previsión de ventas, una cotización de mercado ni una valoración independiente.

## Supuestos

El máximo es 42,000,000,000,000 AJOP. Se acuña inicialmente el 10%, dividido en 5% libre y 5% bloqueado hasta vender todo el 90% restante. Se supone una tasa fija de 100 AJOP por USDC y que todas las compras se completan. El reparto de los ingresos brutos es 50% tesoro permanente, 25% liquidez y 25% presupuesto sujeto a gobierno. No se incluyen costes ni comisiones externas.

| Concepto | Escenario completo |
| --- | ---: |
| Asignación inicial libre | 2,100,000,000,000 AJOP |
| Asignación inicial bloqueada | 2,100,000,000,000 AJOP |
| Venta pública | 37,800,000,000,000 AJOP |
| Ingreso bruto hipotético | 378,000,000,000 USDC |
| Tesoro | 189,000,000,000 USDC |
| Liquidez | 94,500,000,000 USDC |
| Presupuesto | 94,500,000,000 USDC |
| Inventario AJOP para emparejar toda la liquidez a la tasa de venta | 9,450,000,000,000 AJOP |

El precio de venta de 0.01 USDC por AJOP implica un valor totalmente diluido de 420,000,000,000 USDC a esa tasa. No representa el valor de mercado, fondos disponibles ni una garantía de precio. La valoración declarada de las oficinas es un dato separado y no respalda ese precio en cadena.

## Decisión de liquidez

La venta ya asigna todo el 90% a compradores y el 10% inicial tiene beneficiarios definidos. El inventario adicional necesario para emparejar el 25% de USDC equivale al 22.5% del suministro máximo. La emisión adicional superaría el límite. Hace falta una aportación voluntaria de titulares, adquirir AJOP existentes con una fuente de fondos autorizada o aprobar una distribución o política de liquidez diferente. Una cola de liquidez puede diferir la operación y dejar USDC inmovilizado. El precio de mercado puede impedir la aportación al precio previsto.

Un pago de 100 USDC entregaría 10,000 AJOP y repartiría 50, 25 y 25 USDC. Emparejar los 25 USDC requeriría 2,500 AJOP existentes. En el escenario de presupuesto de 100 USDC, el bloqueo de cuatro veces el equivalente exigiría 40,000 AJOP durante 365 días. El cálculo usa la tasa fija candidata y no el precio de mercado.

Antes de abrir la venta deben confirmarse los parámetros de gobierno, el origen y control del inventario LP, el tratamiento del saldo pendiente y las condiciones legales y operativas del tesoro no recuperable. Ninguna cifra anterior acredita ingresos o liquidez existente.

## Reproducción

Ejecutar `node scripts/model-ajop-progressive-economics.mjs docs/launch/ajop-launch-decisions-2026-12-20.json`. El cálculo usa enteros de unidades completas y rechaza escenarios que no dividen exactamente. Ejecutar las pruebas con `node --test scripts/model-ajop-progressive-economics.test.mjs`.
