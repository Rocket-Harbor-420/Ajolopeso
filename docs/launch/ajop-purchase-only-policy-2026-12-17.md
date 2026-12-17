# AJOP · pauta de distribución por compra

17 de diciembre de 2026 · José Roberto de la Vega Arvizu

La instrucción más reciente establece una asignación inicial desbloqueada del 5 % para el operador/equipo desarrollador. El resto se desbloquea únicamente mediante compras pagadas con stablecoin o ETH. Esta lectura requiere confirmar si operador y equipo comparten una sola asignación del 5 %. No se asume una segunda asignación.

## Cantidad por confirmar

En español, 42 billones equivale a 42 000 000 000 000. El expediente anterior usó 42 000 000 000, equivalente a 42 mil millones. La diferencia es de mil veces. Los cálculos en AJOP son los siguientes.

| Total | 5 % inicial | 95 % para compras |
|---:|---:|---:|
| 42 000 000 000 | 2 100 000 000 | 39 900 000 000 |
| 42 000 000 000 000 | 2 100 000 000 000 | 39 900 000 000 000 |

Confirmar el total numérico y si es el máximo de emisión. Ninguno de los escenarios constituye una cantidad aprobada para acuñar.

## Diferencias con el código anterior

`AjopLaunchFactory` incorpora un 30 % para una bóveda de hitos y `AjolopesoFixedSupply` coloca la asignación del equipo en un contrato de vesting con un año de espera. `BaseUsdcAjopSale` acepta únicamente USDC. Esta combinación todavía no satisface la nueva pauta y no debe presentarse como lista para emitir bajo ella.

La siguiente implementación deberá entregar el 5 % al beneficiario acordado sin vesting inicial y mantener el 95 % en un contrato de venta que solo lo entregue contra pago válido. No deberá existir una vía administrativa que libere inventario sin compra. Si queda inventario sin vender, deberá permanecer bloqueado hasta definir una política compatible con esta regla.

## Decisiones de la venta

- Identificar beneficiario del 5 %, tesorería de cobro y administrador de pausa.
- Elegir red y stablecoins concretas. USDC nativo en Base es un candidato sujeto a aprobación; ETH nativo de Base requiere un mecanismo de cotización y límites de antigüedad y deslizamiento.
- Confirmar precio y tramos, unidades, redondeo, límites y cambios de precio. Los tramos históricos requieren aprobación bajo la nueva distribución.
- Definir plazos, cancelación, devoluciones, tratamiento del inventario no vendido y términos aplicables al comprador.

`node scripts/ajop-distribution-policy.mjs 42000000000` calcula un escenario de planificación. El argumento es una cantidad entera explícita en AJOP y no activa transacciones. El validador exige divisibilidad por 20 para representar exactamente el 5 % en unidades enteras.
