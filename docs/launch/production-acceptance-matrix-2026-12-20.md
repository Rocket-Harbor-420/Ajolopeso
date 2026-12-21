# Ajolopeso · matriz de aceptación de producción

Responsable del proyecto José Roberto de la Vega Arvizu. Revisión técnica del 20 de diciembre de 2026. Esta matriz distingue el código del repositorio, el servicio publicado y la operación comercial demostrada. La misión continúa abierta.

**Actualización operativa.** El coordinador AJOP ya tiene un recibo exitoso en Base. La verificación finalizada de código y roles y la distribución aprobada se documentan en [estado operativo](production-operation-status-2026-12-20.md). La emisión del token y la apertura comercial siguen pendientes de sus operaciones específicas.

## Revisión del 21 de diciembre

La versión 33 del servicio recuperó HTTP 200 en `/readyz` con dos RPC saludables tras configurar el proveedor alternativo. La recepción sigue pausada. El [registro de disponibilidad](base-readiness-recovery-2026-12-21.json) recoge la observación y la revisión del entorno. Los proveedores públicos pueden limitar tráfico y la disponibilidad requiere seguimiento. No se realizó un pago.

## Preflight del pagador · 21 de diciembre

La dirección Base 2 consultada tiene ETH para gas y 0 USDC. Dos RPC coincidieron en el bloque 73112718. La simulación no pasó y no se envió ninguna transacción. [Registro](base-pilot-payer-preflight-2026-12-21.json). Se requiere un pagador distinto autorizado con al menos 0.01 USDC y gas para volver a evaluar el piloto.

## Evidencia pública observada

El [servicio Base/USDC](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/) respondió con `/readyz` saludable, cadena 8453, dos RPC saludables, esquema de piloto listo y recepción general pausada. `/openapi.json` anunció 0.15.0 y documentó creación y cierre de pilotos. Sites confirmó la versión 30, commit `7a1a0ac7020b99448209e688a7e3f89a880cf735`, despliegue `appgdep_6b2791ce5d4881919657e57214179f32`. Estas lecturas acreditan disponibilidad puntual y configuración declarada, sin demostrar un pago.

La versión 31 sustituyó a la 30 con recuperación del checkout ante recarga o resultado incierto. El despliegue y las comprobaciones de lectura están documentados en [checkout-recovery-v31](checkout-recovery-v31-2026-12-20.md). La recepción general sigue pausada.

La versión 32 añade coordinación entre pestañas del mismo perfil y origen. Véase la [evidencia de publicación y pruebas](checkout-tab-coordination-v32-2026-12-20.md). La coordinación no sustituye la conciliación en el servidor.

## Entregables y evidencia

| Entregable | Implementación y evidencia | Estado y límite |
| --- | --- | --- |
| 1. Contratos y artefactos | [Router](../../src/payments/BaseUsdcInvoiceRouter.sol), [emisión progresiva](../../src/tokens/AjolopesoProgressive.sol), [venta](../../src/sales/BaseUsdcAjopProgressiveSale.sol), [bóveda](../../src/launch/AjopStakedBudgetVault.sol) | Compilación y pruebas locales. El router es opcional y el token progresivo no tiene despliegue acreditado. |
| 2. Despliegue y verificación | [Verificador del router](../../scripts/verify-base-router-deployment.mjs), [estimador](../../scripts/estimate-base-usdc-invoice-router-deploy.mjs), [piloto](../../scripts/sites-mainnet-pilot.ps1) | Preparación sin firma. Requiere control de roles y firma del operador para desplegar. |
| 3. Redes | [Registro EVM](../../sdk/evm-payment-networks.js), [configuración del servicio](../../cloudflare/merchant-api-base-usdc/OPERATIONS.md) | Base/USDC es la ruta comercial publicada y pausada. Otros adaptadores y testnets tienen alcance distinto. Cosmos/ATOM requiere integración independiente. |
| 4. Checkout | [Checkout alojable](../../cloudflare/merchant-api-base-usdc/src/checkout.js), [pruebas](../../cloudflare/merchant-api-base-usdc/test/index.test.mjs) | Servicio publicado, sin pago mainnet conciliado acreditado en esta revisión. |
| 5. Panel | `/merchant` y `/operations` del servicio; [código](../../cloudflare/merchant-api-base-usdc/src/operations.js), [panel local](../../products/merchant-toolkit/dashboard) | Interfaces disponibles en código. Verificar sesión, roles, exportación y recuperación con cuentas autorizadas. |
| 6. API y OpenAPI | [Especificación](../../cloudflare/merchant-api-base-usdc/src/openapi.js), `/openapi.json` publicado | API alojada, con autenticación y piloto limitado. Recepción general pausada. |
| 7. SDK | [SDK](../../sdk), [pruebas del verificador](../../sdk/merchant-verifier.test.js) | Biblioteca local con pruebas; instalación y operación por un comercio externo pendientes de evidencia. |
| 8. CLI | [CLI](../../products/merchant-toolkit/cli/ajopeso.mjs), [pruebas](../../products/merchant-toolkit/cli/ajopeso.test.mjs) | Implementación local con parámetros explícitos de entorno. |
| 9. Adaptadores | [Redes EVM](../../sdk/evm-payment-networks.js), [pruebas de paridad](../../scripts/network-parity.test.mjs) | La configuración no activa redes adicionales. BNB y Cosmos necesitan su propia aceptación operativa. |
| 10. Conciliación y webhooks | [Verificador](../../cloudflare/merchant-api-base-usdc/src/lib/merchant-verifier.js), [webhooks](../../cloudflare/merchant-api-base-usdc/src/lib/webhooks.js), [registro compartido](../../cloudflare/merchant-api-base-usdc/drizzle/0014_shared_transaction_claims.sql) | Pruebas de doble crédito, finalidad y reintentos. Verificar entrega y conciliación con un comercio real. |
| 11. Infraestructura y migraciones | [Worker](../../cloudflare/merchant-api-base-usdc/src/index.js), [migraciones](../../cloudflare/merchant-api-base-usdc/drizzle), [Compose](../../deploy/compose.production.yml) | D1 y almacenamiento de respaldo declarados listos por el servicio. El despliegue alternativo PostgreSQL tiene procedimientos propios. |
| 12. Seguridad y recuperación | [Restauración aislada](../../cloudflare/merchant-api-base-usdc/scripts/restore-backup-drill.mjs), [respaldo v30](base-backup-restore-v30-2026-12-20.json), [procedimientos](../../cloudflare/merchant-api-base-usdc/OPERATIONS.md) | Respaldo cifrado actual restaurado en SQLite aislado con integridad verificada. Falta comprobar recuperación independiente del operador. |
| 13. Soporte | [Guía bilingüe](../../products/merchant-toolkit/SUPPORT.md) | Guía utilizable, sin personal ni horario de respuesta garantizados. |
| 14. Integración | [Guía del toolkit](../../products/merchant-toolkit/README.md), [SDK de producción](../../sdk/PRODUCTION-MERCHANT.md) | Ejemplos y conectores locales. Validar instalación en el comercio elegido. |
| 15. Matriz de funciones | Este documento y [revisión de disponibilidad](base-merchant-readiness-2026-12-20.md) | Estados sujetos a evidencia nueva. |
| 16. Decisiones y dependencias | [Emisión progresiva](ajop-progressive-mint-review-2026-12-20.md) | Destinatarios y gobierno aprobados. Falta definir el inventario de liquidez. |
| 17. Presupuesto | [Estimación de infraestructura](ajop-infrastructure-budget-2026-12-17.md), [comisiones del piloto](base-pilot-fee-preflight-2026-12-17.md) | Las cotizaciones históricas vencen. Recalcular antes de solicitar fondos o firma. |
| 18. Expediente AJOP | [Revisión progresiva](ajop-progressive-mint-review-2026-12-20.md), [pruebas](../../test/AjopStakedBudgetVault.t.sol) | Candidata local. Falta resolver parámetros económicos y control de despliegue. |
| 19. Aceptación de producción | `/readyz`, `/openapi.json` y esta matriz | Incompleta. Falta operación mainnet firmada, conciliada y sin doble crédito, más recuperación comprobada. |
| 20. Mantenimiento | [Monitor](../../scripts/monitor-production.mjs), [flujo de monitorización](../../.github/workflows/public-service-monitor.yml), [operaciones](../../cloudflare/merchant-api-base-usdc/OPERATIONS.md) | Herramientas y flujos disponibles. Comprobar ejecución efectiva de alertas y despacho antes de abrir recepción general. |

## Criterios pendientes de cierre

1. Verificar un pagador autorizado distinto del receptor, saldo de 0.01 USDC y gas en Base. Ejecutar el preflight de solo lectura y obtener la firma del pagador para un piloto limitado. Registrar hash, bloque y conciliación. Un piloto financiado por el operador se clasifica como interno.
2. Verificar exportación, control de duplicados, soporte, alertas y restauración en el entorno publicado. Confirmar que el operador recupera acceso por un procedimiento independiente.
3. Registrar fuente externa, restricciones, costes y comprobante de cualquier ingreso liquidado. Una orden creada o una oferta pendiente no constituyen ingreso.
4. Mantener la recepción general pausada hasta validar los controles operativos. La emisión AJOP se acepta por separado de los pagos de comercios.

El modo `Check` de `scripts/sites-mainnet-pilot.ps1` consulta la orden autenticada y, al confirmarse, cierra el acceso del piloto y contrasta la exportación con la transacción finalizada en dos RPC. Comprueba el importe de 0,01 USDC, el pagador, el receptor, la llamada y el evento de transferencia. La evidencia resultante no demuestra por sí sola el origen externo, el consentimiento ni el reconocimiento contable. Esas comprobaciones siguen a cargo del operador. Si falla la lectura, revisar el estado antes de repetir cualquier pago.

El [procedimiento de recuperación portátil](portable-merchant-recovery-2026-12-20.md) permite exportar las credenciales con una contraseña del operador e importarlas bajo otro usuario de Windows. La restauración aislada del respaldo v30 pasó en la cuenta actual. La recuperación independiente todavía requiere una ejecución del operador en otro entorno.

## Validación de esta revisión

El [despacho alojado de webhooks](hosted-webhook-dispatch-2026-12-20.md) se habilitó en GitHub Actions y su ejecución manual terminó correctamente sin eventos pendientes. La tarea local quedó activa como respaldo condicionado. Falta observar una ejecución programada y una entrega real.

El Worker del Site pasó 63 pruebas locales y compiló. La copia del repositorio pasó 66 pruebas del Worker. Las pruebas de contrato de emisión y presupuesto pasaron diez casos locales en la revisión precedente. Estas pruebas no acreditan transacciones reales ni auditoría externa.

## Seguimiento del 21 de diciembre

La revisión de entrega falló porque el índice de fuentes no incluía cuatro scripts de planificación y preflight añadidos a la rama principal. La [corrección del índice](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/119) pasó la revisión automática y se integró. La compilación, el paquete de entrega y el arranque aislado del servidor pasaron. El arranque aislado no acredita un pago real.

La consulta pública de `/readyz` devolvió HTTP 200 con dos RPC saludables y recepción pausada. `/openapi.json` respondió con la versión 0.15.0. En el bloque finalizado `73118496`, dos RPC coincidieron en que la dirección Base 3 `0xE731C2f3dcd2BDd4A4aD3f48BC56bF52eB3D1c4A` tenía 0 ETH y 0 USDC. El preflight no pasó y no se transmitió ninguna transacción. La [lectura anterior de Base 2](base-pilot-payer-preflight-2026-12-21.json) también encontró 0 USDC. Hace falta un pagador autorizado distinto del receptor con al menos 0.01 USDC y gas en Base, y su firma para el piloto. Una transferencia propia se contabiliza como interna.

## Checkout publicado · versión 34 · 21 de diciembre

El checkout muestra el nombre del comercio y el concepto opcional fijado al crear la orden. La [evidencia de publicación](checkout-order-context-v34-20261221.md) documenta las pruebas y la disponibilidad. La recepción general sigue pausada y no se realizó un pago real en esta revisión.

## Conciliación de entradas · doble RPC · 21 de diciembre

El escaneo del intervalo finalizado 73137800–73143547 encontró cero entradas de USDC nativo a la dirección operativa en ambos RPC. Los proveedores coincidieron en el bloque de referencia y en los registros. Blockscout aún no tenía el bloque de referencia, por lo que su resultado no se considera corroboración independiente. [Evidencia](base-usdc-inflow-dual-rpc-20261221.json) y [procedimiento](scan-base-usdc-incoming-20261221.ps1). La comprobación cubre solo esa red, activo, dirección e intervalo y no establece la procedencia comercial de una transferencia.

## Estados de pago publicados · versión 35 · 21 de diciembre

El checkout muestra los estados de pago y devolución y permite actualizar la consulta. La [evidencia](checkout-payment-states-v35-20261221.md) registra pruebas, despliegue y límites. La recepción general continúa pausada.

## Filtros de conciliación publicados · versión 36 · 21 de diciembre

El panel y la API incorporan filtros y exportaciones por estado de pago y devolución. La [evidencia de la versión 36](merchant-payment-filters-v36-20261221.md) registra pruebas, publicación y límites. La recepción general sigue pausada y no se transmitió un pago en esta revisión.

## Lectura incremental de tesorería · 21 de diciembre

La revisión de los bloques finalizados 73143548–73153547 encontró cero entradas USDC en dos proveedores. El [informe](base-usdc-inflow-refresh-20261221.md) enlaza el resultado y el procedimiento reproducible. El alcance se limita a Base, USDC y la dirección indicada.

## Respaldo y restauración aislada · 21 de diciembre

La [copia de la versión 36](backup-recovery-v36-20261221.md) se restauró en la cuenta actual con controles de integridad. La recuperación independiente del operador continúa pendiente.
