# Ajolopeso — diseño económico propuesto

**Estado: prototipo local; no constituye oferta, garantía, asesoría ni instrucción para enviar fondos.** No hay contratos desplegados, reservas financiadas, tokens en circulación ni ventas abiertas.

## Meta y etapas

AJOP apunta a MXN $1 y a redenciones bajo reglas públicas. La primera etapa usa USDT0 en Arbitrum como reserva, con custodia del contrato y dependencia de un oráculo MXN/USDT0. USDT0 es interoperable y respaldado por USD₮, pero añade riesgo de emisor y LayerZero. Este arranque no es descentralizado ni garantiza precio de mercado. La fase posterior evaluaría colateral cripto independiente, sobrecolateralización, liquidaciones y gobernanza comunitaria. AXO solo podría ser una parte limitada de ese colateral.

La red de prueba es Arbitrum Sepolia. El script local despliega mUSDT0 de faucet y un feed manual de prueba; no representa el activo de reserva de producción. El script no se conecta a Arbitrum One.

Referencia de producción consultada el 25 de octubre de 2026: la documentación oficial de USDT0 lista el contrato **Token** de Arbitrum One (chain ID 42161) como `0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9`. La lista puede cambiar; antes de desplegar se debe volver a verificar red, bytecode, símbolo, decimales, función de transferencia y estatus del activo con [USDT0 Deployments](https://docs.usdt0.to/technical-documentation/deployments). Ese address no se configura automáticamente en el contrato de reserva.

## Emisión, reserva y redención

Para emitir 1 AJOP, se depositan USDT0 por valor de al menos MXN $1.20 según un feed de ocho decimales. Los MXN $0.20 adicionales son colchón de reserva y no dan derecho a una redención mayor. La redención quema 1 AJOP y entrega USDT0 equivalente a MXN $1 con el precio vigente. No hay tarifa de redención ni función administrativa para retirar reserva. La emisión se rechaza si la cobertura posterior cae bajo 120%. El contrato también bloquea operaciones que usen el oráculo si el precio cambia más de 10% frente al último valor aceptado; gobernanza debe revisar y aceptar un valor nuevo. El límite de suministro AJOP se fija al desplegar.

La redención da una vía de arbitraje condicionada a solvencia, precio válido, liquidez y operación del contrato. No impide que el precio de mercado se desvíe ni garantiza que nunca caiga bajo MXN $1.

## Paquete de apoyo de MXN $2

| Destino | MXN equivalentes | Tratamiento |
|---|---:|---|
| Reserva AJOP | $1.20 | Segregada en el contrato; cubre emisión y redención. |
| AXO | $0.80 | 1 AXO por AJOP del paquete; no es colateral de AJOP. |
| Operador | $0.25 | Solo desde la venta del componente AXO. |
| Tesorería de liquidez | $0.275 | Capital LP separado de la reserva; contribuye al pool Uniswap v3. |
| Desarrollo | $0.275 | Tesorería pública para desarrollo del proyecto. |

Las cantidades del paquete se convierten a USDT0 con el feed vigente y se muestran antes de firmar. En lotes, el contrato divide en partes iguales el remanente del componente AXO después de la asignación del operador; una unidad mínima indivisible de USDT0 puede asignarse al fondo de desarrollo por redondeo. El evento y el contador `totalLiquidityFunding` registran la parte acumulada a LP. El saldo LP no es reserva ni se puede usar para cubrir redenciones.

AXO se entrega al comprar o se bloquea voluntariamente por 3, 6 o 12 meses. El bloqueo no multiplica tokens ni promete rendimiento monetario. El máximo de AXO se configura antes del despliegue y debe publicarse antes de cualquier venta.

## Pagos y DEX

La PWA integra el factory, quoter y router de Uniswap v3 en Arbitrum Sepolia. Muestra cobertura, precio spot, financiación acumulada de LP, saldo de la tesorería, liquidez activa e impacto estimado. La app requiere emisión habilitada, cobertura mínima de 120%, feed dentro del umbral de 10%, pool inicializado y profundidad de hasta 1% para MXN $100 equivalentes; repite estas comprobaciones antes de firmar. El swap usa 1% de tolerancia y aprobación exacta del importe. Esto no bloquea llamadas directas a Uniswap. No hay pool AJOP ni swap real hasta desplegar contratos de prueba y crear/fondear el pool.

La puerta propuesta para abrir el DEX real requiere que la cotización de MXN $100 equivalentes tenga como máximo 1% de impacto estimado y que existan controles operativos sobre la posición LP. Crear un pool no crea liquidez: cada AJOP aportado al pool cuenta dentro del suministro y debe conservar su cobertura en reserva. El capital LP queda expuesto a pérdida impermanente y variación del precio.

## Riesgos y límites

- USDT0, Tether, LayerZero, el precio MXN/USD, la custodia, el puente/interoperabilidad, los contratos, el DEX, la tesorería y la regulación pueden fallar o perder valor.
- Si el feed está vencido, es inválido o diverge, la cotización y las funciones que dependen del feed se detienen. El sistema no debe presentar un precio fijo garantizado.
- Un pool poco profundo puede mostrar alto impacto y no permite swaps útiles; no se cubre con fondos de reserva.
- Las pruebas usan mocks. No verifican soporte de Tether, solvencia de USDT0, calidad del oráculo de producción, cumplimiento legal ni seguridad económica.
- Cualquier fase cripto futura necesita colateral independiente, límites de exposición, liquidaciones estresadas y oráculos descentralizados. No usar AXO como único respaldo.

## Puertas antes de recaudar o abrir mainnet

1. Fijar los topes AJOP y AXO, roles, feed y reglas de pausa.
2. Obtener revisión legal y fiscal mexicana de emisión, venta, redención, custodia, promoción, pagos al operador y protección al consumidor.
3. Financiar gas de despliegue, auditoría y reserva separada de MXN $1.20 equivalente por cada AJOP inicial; financiar el pool por separado.
4. Auditar contratos e integración, corregir hallazgos y publicar direcciones, bytecode, reservas, fondos LP, riesgos y procedimientos de emergencia.
5. Probar redención real y profundidad del DEX en operaciones controladas; mantener ventas y swaps públicos cerrados hasta la aprobación del operador.
