# Inventario de liquidez de AJOP

El contrato reserva el 90 % del máximo para compras y destina el 25 % del USDC recibido a liquidez. A 100 AJOP por USDC, aportar la parte de liquidez al mismo precio requiere AJOP adicional al vendido al público. El máximo de 42 000 000 000 000 AJOP no permite emitir ese inventario adicional.

## Escenario de distribución completa

| Concepto | Cantidad |
| --- | --- |
| Venta pública | 37 800 000 000 000 AJOP |
| Ingreso bruto teórico a la tasa de diseño | 378 000 000 000 USDC |
| Tesoro, 50 % | 189 000 000 000 USDC |
| Liquidez, 25 % | 94 500 000 000 USDC |
| Presupuesto, 25 % | 94 500 000 000 USDC |
| AJOP necesario para aportar toda esa liquidez al precio de diseño | 9 450 000 000 000 AJOP |

Estas cantidades son escenarios aritméticos. No representan demanda, ventas, reservas ni precio de mercado. El contrato mantiene USDC pendiente cuando no hay inventario suficiente o el router no puede aportar dentro de los límites.

Una aportación voluntaria de los 2 100 000 000 000 AJOP iniciales libres cubriría, a ese precio, la liquidez de 8 400 000 000 000 AJOP vendidos. Para la distribución completa aún faltarían 7 350 000 000 000 AJOP. El cálculo no autoriza disponer de la asignación del operador.

## Decisión y seguimiento

Antes de abrir ventas, documentar la fuente voluntaria de inventario, sus condiciones y la cantidad disponible. Si se propone cambiar la asignación o el mecanismo de liquidez, registrar la decisión del operador y revisar el contrato antes del lanzamiento. No contar la bóveda bloqueada como inventario disponible. Mantener por separado los USDC pendientes y las aportaciones LP efectivas.

El cálculo reproducible acepta cantidades enteras de AJOP vendidos e inventario disponible como argumentos. Sin argumentos calcula la distribución completa con inventario cero.

```powershell
node scripts/plan-ajop-liquidity-inventory.mjs 8400000000000 2100000000000
node --test scripts/plan-ajop-liquidity-inventory.test.mjs
```
