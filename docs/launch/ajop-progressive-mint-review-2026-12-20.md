# AJOP · revisión de emisión progresiva

Estado al 20 de diciembre de 2026. Candidata local sin despliegue ni autorización de gasto.

## Cambio solicitado

Se interpreta el nombre «Juliopeso» como Ajolopeso. La nueva propuesta acuña 10% al inicio y hasta 90% exclusivamente al vender por USDC. El suministro de referencia previo es 42,000,000,000,000 AJOP. Con ese suministro, el inicio sería 4,200,000,000,000 AJOP y quedarían 37,800,000,000,000 para ventas.

`AjolopesoProgressive` acuña el 10% a una dirección explícita. Vincula una sola vez la venta y limita toda emisión posterior al máximo. La dirección inicial recibe tokens transferibles. Las asignaciones con bloqueo requieren un contrato de vesting verificado antes de usarlo como destinatario.

`BaseUsdcAjopProgressiveSale` comienza pausada, admite únicamente USDC nativo de Base y vincula pago, distribución y acuñación en una transacción. El precio es un parámetro inmutable de despliegue. La tasa anterior de 100 AJOP por USDC se utiliza solo en las pruebas. La venta exige importes USDC divisibles en cuatro unidades mínimas para el reparto exacto de la bóveda existente.

La bóveda existente reparte 50% a tesoro permanente, 25% a gestor de liquidez y 25% a bóveda de propuestas. El contrato de presupuesto existente emplea voto delegado con instantáneas. Ese mecanismo no implementa todavía el nuevo requisito de staking de 12 meses y cuatro veces el importe solicitado.

## Decisiones necesarias antes de desplegar

- Confirmar que el nombre se refiere a Ajolopeso, el máximo de 42 billones y la tasa de venta en USDC.
- Definir destinatarios y cantidades del 10% inicial, incluidos equipo, operador, liquidez y sus bloqueos. Confirmar cuáles asignaciones anteriores se sustituyen.
- Precisar quién hace staking, qué activo se bloquea durante 12 meses, qué significa cuatro veces el importe solicitado, cuándo se devuelve o libera el stake y cómo se aprueba una propuesta.
- Resolver el inventario de AJOP para liquidez. El gestor existente usa AJOP adicionales al precio de venta. Si el 90% entero se entrega a compradores y la liquidez recibe 25% del USDC, haría falta hasta 22.5% del suministro adicional a ese precio. El 10% inicial no cubre esa cantidad ni deja margen para otras asignaciones. Definir el origen de esos AJOP o cambiar el reparto o la política de liquidez.
- Identificar públicamente las direcciones y controles de tesoro, liquidez, gobernanza, administración y recuperación. Preparar y aprobar el coste total de despliegue y activación antes de firmar con Ledger.

## Evidencia y límites

`forge test --match-path test/AjolopesoProgressive.t.sol` comprueba acuñación inicial, compra pagada, tope, autorización, pausa, vencimiento, protección de salida y reparto 50/25/25 con USDC y liquidez simulados. Las pruebas no acreditan un despliegue ni una compra real. Los contratos anteriores de suministro fijo siguen separados y no deben usarse para lanzar este modelo.
