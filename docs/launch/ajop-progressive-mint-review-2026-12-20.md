# AJOP · revisión de emisión progresiva

Estado al 20 de diciembre de 2026. Candidata local sin despliegue ni autorización de gasto.

## Cambio solicitado

Se interpreta el nombre «Juliopeso» como Ajolopeso. La nueva propuesta acuña 10% al inicio y hasta 90% exclusivamente al vender por USDC. El suministro de referencia previo es 42,000,000,000,000 AJOP. Con ese suministro, el inicio sería 4,200,000,000,000 AJOP y quedarían 37,800,000,000,000 para ventas.

`AjolopesoProgressive` acuña el 10% a una dirección explícita. Vincula una sola vez la venta y limita toda emisión posterior al máximo. La dirección inicial recibe tokens transferibles. Las asignaciones con bloqueo requieren un contrato de vesting verificado antes de usarlo como destinatario.

`BaseUsdcAjopProgressiveSale` comienza pausada, admite únicamente USDC nativo de Base y vincula pago, distribución y acuñación en una transacción. El precio es un parámetro inmutable de despliegue. La tasa anterior de 100 AJOP por USDC se utiliza solo en las pruebas. La venta exige importes USDC divisibles en cuatro unidades mínimas para el reparto exacto de la bóveda existente.

La bóveda existente reparte 50% a tesoro permanente, 25% a gestor de liquidez y 25% a bóveda de propuestas. Se añadió `AjopStakedBudgetVault` como candidata para ese último destino. Sustituye la bóveda de presupuesto anterior en un despliegue nuevo.

La candidata acepta propuestas con destinatario, presupuesto en USDC y hash de descripción. Comprueba el saldo disponible al proponer y al pagar. Los holders votan con poder delegado en una instantánea anterior a la propuesta y uno o más pueden bloquear AJOP para ella. Cada depósito queda recuperable después de 365 días desde el último depósito de ese holder en esa propuesta. Una mayoría favorable, el cuórum configurado, el bloqueo agregado de cuatro veces y el saldo suficiente habilitan el pago tras la demora. La solicitud caduca si no se ejecuta a tiempo. Los bloqueos de propuestas rechazadas también duran 365 días.

Para convertir el presupuesto a AJOP, esta candidata usa una tasa fija configurable de AJOP por USDC y redondea hacia arriba. Es una decisión de diseño provisional que requiere confirmación. Por ejemplo, a 100 AJOP por USDC, una solicitud de 100 USDC exige 40,000 AJOP bloqueados. El pago es de 100 USDC al destinatario. La tasa no representa un precio de mercado. Hay que decidir tasa, cuórum, duración de votación y demora antes del despliegue.

## Decisiones necesarias antes de desplegar

- Confirmar que el nombre se refiere a Ajolopeso, el máximo de 42 billones y la tasa de venta en USDC.
- Definir destinatarios y cantidades del 10% inicial, incluidos equipo, operador, liquidez y sus bloqueos. Confirmar cuáles asignaciones anteriores se sustituyen.
- Confirmar la conversión de USDC a AJOP para calcular el bloqueo, el destino del pago, cuórum, duración de votación, demora y devolución del bloqueo al cumplirse el año incluso si la propuesta fue rechazada.
- Resolver el inventario de AJOP para liquidez. El gestor existente usa AJOP adicionales al precio de venta. Si el 90% entero se entrega a compradores y la liquidez recibe 25% del USDC, haría falta hasta 22.5% del suministro adicional a ese precio. El 10% inicial no cubre esa cantidad ni deja margen para otras asignaciones. Definir el origen de esos AJOP o cambiar el reparto o la política de liquidez.
- Identificar públicamente las direcciones y controles de tesoro, liquidez, gobernanza, administración y recuperación. Preparar y aprobar el coste total de despliegue y activación antes de firmar con Ledger.

## Evidencia y límites

`forge test --match-path test/AjolopesoProgressive.t.sol` comprueba acuñación inicial, compra pagada, tope, autorización, pausa, vencimiento, protección de salida y reparto 50/25/25 con USDC y liquidez simulados. Las pruebas no acreditan un despliegue ni una compra real. Los contratos anteriores de suministro fijo siguen separados y no deben usarse para lanzar este modelo.

`forge test --match-path test/AjopStakedBudgetVault.t.sol` comprueba la suma de bloqueos de varios holders, el pago aprobado, la recuperación del principal, la falta de capacidad o bloqueo suficiente, el rechazo, la caducidad y la prevención de doble pago y sobregiro entre propuestas.

## Secuencia de despliegue sin firma

`scripts/prepare-ajop-progressive-deployment.mjs CONFIG.json` compila con el Solidity fijado en el proyecto y genera un escenario de cinco creaciones y tres vinculaciones. El archivo de entrada contiene `deployer`, `initialRecipient`, `lpRecipient`, `saleOwner`, `nonce`, `ajopPerUsdc`, `votingSeconds`, `executionDelaySeconds` y `quorumBps`. Las cantidades y el nonce son cadenas decimales. Solo se admiten direcciones públicas y parámetros. No introducir claves, frases de recuperación ni credenciales.

El programa calcula direcciones CREATE a partir del nonce indicado y codifica las llamadas. No consulta la red, no firma, no envía y no calcula comisiones. Los valores son un escenario hasta que el operador confirme los roles y los parámetros. El gestor de liquidez actual exige 100 AJOP por USDC. La venta se crea pausada y el plan no la activa. El inventario de liquidez requiere una transferencia separada desde su propietario autorizado.

Antes de cualquier firma hay que verificar el nonce pendiente y la red, cotizar gas y comisiones de Base, comprobar el control de cada dirección y revisar el código y los datos de cada transacción. Si cambia el nonce, regenerar todo el escenario. Después de cada creación se verifica el código y la dirección antes de vincular. La activación y el suministro de liquidez requieren su propia revisión. La prueba `node --test scripts/prepare-ajop-progressive-deployment.test.mjs` valida la codificación local, sin emitir transacciones.

`scripts/prepare-ajop-progressive-token-draft.mjs DEPLOYER INITIAL_RECIPIENT` consulta dos RPC de Base y prepara un borrador sin firma del primer contrato. Requiere `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL`. Siempre marca `readyForSigning: false` porque el constructor actual entrega el 10% completo, libremente transferible, a un destinatario. No usar ese borrador si hay una asignación inicial bloqueada. La estimación cubre únicamente ese contrato y caduca en cinco minutos. Para lanzar con un reparto inicial de 5% y 5% bloqueado hay que definir las direcciones y utilizar un mecanismo de vesting compatible antes de recalcular.
