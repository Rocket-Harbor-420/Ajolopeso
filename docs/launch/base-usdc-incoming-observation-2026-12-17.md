# Observación de entradas USDC en Base

El informe JSON contiguo recoge un intervalo finalizado de 1,000 bloques consultado el 17 de diciembre de 2026. PublicNode y dRPC coincidieron en cero eventos Transfer entrantes para USDC nativo en la dirección pública del operador. El intervalo es una muestra histórica acotada. No demuestra ausencia de pagos antes o después de esos bloques, ni acredita ingresos comerciales.

El script scripts/scan-base-usdc-incoming.mjs acepta dos URL HTTPS distintas en BASE_MAINNET_RPC_URL y BASE_MAINNET_RPC_FALLBACK_URL y dos números de bloque decimales inclusivos. Rechaza rangos no finalizados y marca como incompleta cualquier consulta fallida. Una coincidencia entre proveedores solo identifica eventos en el intervalo. Antes de registrar ingresos se necesita asociar cada transacción con una contraparte y una actividad externa autorizada, revisar costes y restricciones y evitar duplicados. No firma ni transmite transacciones.

Los RPC públicos tienen límites y no sustituyen la infraestructura de producción. Para cubrir un periodo continuo, mantener el último bloque conciliado como punto de partida y consultar hasta un bloque finalizado posterior, conservando el historial y las interrupciones.

La segunda muestra de 1,000 bloques, del 71491317 al 71492316, está en base-usdc-incoming-71491317-71492316.json. Ambos proveedores coincidieron en cero eventos entrantes de USDC. La consulta no cubre el intervalo 71419290–71491316. El plan gratuito de dRPC limita eth_getLogs a 100 bloques por solicitud. Estas muestras no acreditan financiación externa.

La muestra del 17 de diciembre a las 08:41 UTC, del bloque 71525724 al
71526723, está en `base-usdc-incoming-71525724-71526723.json`. PublicNode y
dRPC completaron la consulta y coincidieron en cero eventos entrantes. Queda
sin cubrir el intervalo 71492317–71525723. La muestra no demuestra ausencia
de ingresos fuera del intervalo consultado.
