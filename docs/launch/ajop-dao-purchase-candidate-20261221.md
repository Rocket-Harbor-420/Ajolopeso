# Candidato de compra DAO de AJOP

Estado al 21 de diciembre de 2026. Código candidato probado localmente. No está desplegado ni autorizado para sustituir el coordinador de Base existente.

## Comportamiento propuesto

El coordinador candidato crea un nuevo token y componentes independientes al ejecutar `launch`. El contrato de venta nace pausado. La compra pública en USDC conserva la asignación de 50% a tesorería retenida, 25% a liquidez y 25% al presupuesto DAO. La ejecución de una propuesta aprobada compra AJOP para su beneficiario con el saldo USDC del presupuesto. El 100% de ese pago se incorpora a la tesorería retenida. No se vuelve a asignar a liquidez ni al presupuesto DAO.

La compra DAO mueve fondos internos. No representa ingresos externos, volumen de compradores independientes ni capitalización de mercado. El contrato de tesorería no ofrece retiro. La liquidez queda en cola si faltan AJOP para aportar o el enrutador no puede ejecutar dentro de sus límites.

Cada propuesta exige bloquear físicamente cuatro AJOP por cada AJOP solicitado. Cada dirección vota con los AJOP bloqueados para esa propuesta y no puede añadir depósitos después de votar. Los tokens no generan recompensas. El bloqueo mínimo es de 365 días desde el último depósito. La misma unidad no puede respaldar simultáneamente otra propuesta. El quórum configurable se calcula sobre el bloqueo requerido, y se exige mayoría favorable. El plazo de votación, la demora de ejecución y el quórum deben aprobarse antes de cualquier despliegue. El precio de referencia es fijo a 100 AJOP por USDC y no representa un precio de mercado.

## Reproducción

Con Node 22 y `npm ci`, ejecutar `npm run compile:ajop-dao-candidate` y `npm run test:ajop-dao-candidate`. La compilación comprueba límites de tamaño de bytecode para Cancun. La prueba usa una red Hardhat local con chain ID 8453 y un USDC de prueba instalado únicamente en esa red en memoria. Comprueba lanzamiento restringido, venta pausada, reparto público, bloqueo, voto, pausa, compra DAO, destino íntegro de USDC, prevención de doble ejecución y recuperación tras el bloqueo. No usa claves del operador ni fondos reales.

## Decisiones y límites

El coordinador ya desplegado es inmutable y no incorpora esta ruta. El candidato crea otro conjunto de contratos y otro token. No se debe presentar como una actualización del contrato existente ni como dirección canónica. Antes de cualquier operación en producción hacen falta una decisión del operador sobre la sustitución o conservación del diseño actual, revisión del código y de sus condiciones económicas, simulación de gas en Base y un plan de provisión de AJOP a la liquidez. La prueba local no valida el enrutador real, la creación de un pool ni el efecto económico de compras circulares. El presupuesto DAO de este candidato solo compra AJOP y no financia directamente gastos en USDC. La conveniencia de esa limitación y la política de tesorería requieren decisión explícita.
