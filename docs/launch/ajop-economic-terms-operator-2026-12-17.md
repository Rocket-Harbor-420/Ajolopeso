# Ficha hist�rica de par�metros econ�micos

La decisi�n posterior establece tesoro permanente, aportaci�n autom�tica de liquidez y presupuesto sujeto a voto de titulares. Consultar [la candidata actual](ajop-proceeds-governance-candidate-2026-12-17.md). Los ejemplos anteriores siguen siendo aritm�ticos.

# AJOP — parámetros económicos comunicados por el operador

Fecha 17 de diciembre de 2026
Operador José Roberto de la Vega Arvizu
Estado decisiones comunicadas, diseño técnico pendiente de validación. Sin despliegue ni venta habilitada.

## Parámetros

- Suministro total 42,000,000,000,000 AJOP.
- Precio propuesto de venta 100 AJOP por USD 1, equivalente a USD 0.01 por AJOP.
- USD 210,000 corresponde a la valoración declarada de las oficinas en San José Iturbide, Guanajuato. No es una reserva acreditada, capital recibido ni FDV del token.
- De los fondos recibidos en stablecoins, 50% financia el proyecto y 50% queda bloqueado como tesoro. Del total recibido, 25% se destina a pools de liquidez y 25% queda a decisión posterior del equipo. Esta lectura distribuye el 50% de financiación entre las dos partidas. Confirmar si los porcentajes deben calcularse sobre fondos brutos o netos de comisiones antes de codificar.
- El 25% de decisión del equipo se refiere a fondos recibidos, no a una asignación adicional de tokens.

## Ejemplos y límites

Suponiendo USDC = USD 1 y sin comisiones, 100 USDC corresponden a 10,000 AJOP. De los 100 USDC, 50 quedarían bloqueados, 25 se asignarían a liquidez y 25 a la decisión del equipo. El valor de USDC puede desviarse de USD 1. La cotización operativa requiere definir fuente, activos admitidos y redondeo.

Si toda la oferta se valorase a ese precio, la FDV teórica sería USD 420,000,000,000. Esta cifra resulta de multiplicar precio por suministro y no representa dinero recibido, liquidez ni un precio garantizado. Si se conserva la propuesta anterior de venta del 50% de los tokens, vender toda esa cuota al precio fijo implicaría USD 210,000,000,000 brutos bajo el supuesto anterior. Es un límite aritmético de escenario, sin evidencia de demanda. La asignación final de tokens y sus hitos necesitan su propio cuadro aprobado.

## Implementación pendiente

La fábrica existente distribuye el USDC de la venta a una tesorería fija. Ese comportamiento todavía no implementa la separación 50/25/25 ni demuestra un bloqueo irrevocable. Antes de activar ventas se necesitan la dirección y control del tesoro bloqueado, condiciones de liberación o ausencia de ellas, destinatario de liquidez, control del 25% discrecional, política de comisiones y devoluciones, y alcance de activos y redes. Definir si la liquidez se aporta automáticamente o mediante una operación independiente y quién controla las posiciones LP.

La lógica debe conservar el importe recibido, impedir doble asignación y separar el polvo de redondeo. No afirmar que se quema USDC cuando se transfiere o bloquea. Las reglas de suministro, vesting y los controles de venta se revisan por separado. No se autoriza un despliegue ni una venta con esta ficha.

## Verificación local

`node scripts/quote-ajop-economic-terms.mjs 100` muestra un escenario sin conexión. `node --test scripts/quote-ajop-economic-terms.test.mjs` comprueba tasas, conservación y límites. El cálculo no firma ni envía transacciones. El redondeo hacia abajo y el remanente explícito son una convención de simulación pendiente de decisión contractual.