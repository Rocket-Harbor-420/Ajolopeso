# AJOP — propuesta de staking con presupuesto finito

17 de diciembre de 2026. Responsable del proyecto José Roberto de la Vega Arvizu.
Estado candidato de código, sin despliegue, financiación ni recompensas activadas.

## Funcionamiento propuesto

`src/staking/AjopStakingPool.sol` recibe AJOP existentes mediante una única
financiación autorizada. El máximo es el 10% del suministro al financiarse.
La financiación fija un inicio y un plazo elegidos al crear el contrato. En la
fábrica, las recompensas comienzan al abrirse la venta. Se admiten depósitos
anteriores al inicio, sin recompensas hasta esa fecha. El presupuesto
se distribuye linealmente en el tiempo entre las participaciones activas,
en proporción al saldo depositado durante cada intervalo. Los depósitos y retiros
actualizan la contabilidad antes de cambiar el saldo. El participante puede
retirar su principal durante o después del plazo y reclamar recompensas acumuladas.
No se acuñan tokens nuevos ni se garantiza una rentabilidad.

Cuando no hay participantes, la emisión programada de ese intervalo queda sin
asignar. Al terminar el plazo, cualquiera puede devolver solo esa parte al
destinatario fijado al crear el contrato. El redondeo puede dejar residuos en
el contrato. No existe una función administrativa para retirar principal o
recompensas devengadas. Los depósitos no otorgan votos en el fondo de presupuesto
durante la custodia en el pool. Hay que evaluar esa consecuencia antes de integrar
la gobernanza.

## Dependencias de lanzamiento

La fábrica candidata crea el pool y lo financia atómicamente con AJOP del
suministro fijo. Exige un presupuesto no nulo de hasta el 10%, una duración
explícita y un destinatario de devoluciones. La suma de todas las partidas debe
coincidir con el suministro. La fábrica y el pool siguen sin desplegarse.
Antes del lanzamiento hay que aprobar el plazo, destinatario de devoluciones,
procedimiento de custodia y asignación exacta.

Las asignaciones históricas de 50% venta, 30% hitos, 10% staking, 5% operador y
5% segunda asignación suman 100%. La liquidez automática exige además inventario
AJOP. Si se conserva el precio de 100 AJOP por USDC y se aporta el 25% del pago
al pool, el inventario de liquidez equivale al 25% del inventario de venta.
Con 50% de venta serían 12.5% adicionales del suministro. Se requiere resolver
esa diferencia y confirmar la asignación del equipo antes de cambiar la fábrica.

Una alternativa aritmética para revisión conserva 30% de hitos, 10% de staking
y dos partidas de 5%, y reduce la venta a 40%. Su inventario de liquidez sería
10%, completando el 100%. Son 16,800,000,000,000 AJOP para venta y
4,200,000,000,000 AJOP para liquidez. Esta alternativa cambia la cuota de venta
y requiere aprobación del operador. No se ha aplicado al contrato.

Para comparar el escenario histórico y la alternativa sin firmar, ejecutar
`node scripts/compare-ajop-allocation.mjs` y
`node scripts/compare-ajop-allocation.mjs 4000`. El argumento expresa la cuota
de venta en puntos básicos. El resultado comprueba la suma del suministro y no
constituye autorización de lanzamiento.

## Verificación

Las pruebas están en `test/AjopStakingPool.t.sol`. Cubren distribución por tiempo,
retiro de principal, devolución de fondos no asignados, límite presupuestario
y restricciones de administración. Ejecutar `forge test --match-path
test/AjopStakingPool.t.sol -vv`. El flujo de GitHub ejecuta estas pruebas en CI.
La revisión local y las pruebas no sustituyen una auditoría independiente ni
acreditan una operación mainnet.
