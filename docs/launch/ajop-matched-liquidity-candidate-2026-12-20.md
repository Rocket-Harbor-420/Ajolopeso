# AJOP: propuesta de emisión para compradores y liquidez

20 de diciembre de 2026. **Borrador sujeto a aprobación del operador.** Esta rama cambia la distribución del modelo progresivo. No autoriza una venta, una transacción en Base ni un cambio del contrato de producción.

## Distribución propuesta

El máximo absoluto sigue siendo 42 000 000 000 000 AJOP. Al crear el sistema se acuñan 2 100 000 000 000 AJOP para el operador y otros 2 100 000 000 000 para la bóveda del equipo. La bóveda entrega su asignación al beneficiario fijo solo cuando se alcanza el suministro máximo.

Con la tasa candidata de 100 AJOP por USDC, cada compra pública acuña cuatro partes para el comprador y una para el gestor de liquidez. Si toda la distribución restante se vende de esta forma, el 72% del máximo corresponde a compradores y el 18% a inventario de liquidez. El 5% del operador y el 5% del equipo completan el 100%. Las compras de la DAO consumen parte del 90% restante y modifican esos porcentajes finales. La alternativa anterior asignaba el 90% a compradores y requería una fuente adicional de AJOP para liquidez. La nueva distribución necesita aprobación expresa.

Una compra de 100 USDC entrega 10 000 AJOP al comprador y acuña 2 500 AJOP para el gestor. Del pago, 50 USDC quedan en tesorería, 25 se destinan al gestor de liquidez y 25 al presupuesto de gobierno. El gestor intenta añadir ambos activos al pool con límites de ejecución. Si el router falla o el precio no cumple los límites, los fondos quedan pendientes y cualquiera puede reintentar con los mismos destinatarios y límites. Un reintento puede seguir fallando. Los saldos residuales y los tokens LP requieren seguimiento.

| Escenario hipotético de distribución completa | Importe |
| --- | ---: |
| AJOP para compradores | 30 240 000 000 000 |
| AJOP para liquidez | 7 560 000 000 000 |
| USDC brutos | 302 400 000 000 |
| USDC tesorería | 151 200 000 000 |
| USDC liquidez | 75 600 000 000 |
| USDC presupuesto | 75 600 000 000 |

Los importes resultan del cálculo y suponen compras completas a la tasa fija. No representan demanda, ingresos ni liquidez existentes. La tasa implica 0,01 USDC por AJOP y una valoración totalmente diluida teórica de 420 000 000 000 USDC. El precio negociado puede diferir sustancialmente. El contrato de tesorería actual no ofrece una vía de retiro para su parte retenida. Antes de lanzar hay que decidir si esa inmovilización permanente cumple el objetivo del operador. También deben revisarse la titularidad y salida de posiciones LP, los riesgos de arbitraje y las condiciones jurídicas y económicas de la oferta.

## Gobierno de la candidata

Cada voto utiliza los AJOP depositados para esa propuesta. El principal queda bloqueado durante 365 días desde el último depósito, sin recompensa. Los mismos tokens no pueden votar en otra propuesta mientras estén bloqueados. La ejecución requiere votos comprometidos por al menos cuatro veces el equivalente AJOP del desembolso a la tasa fija, mayoría favorable y el plazo de ejecución. El límite de 25% se aplica al valor calculado a esa tasa, sin ajuste automático al precio de mercado.

Al ejecutarse una propuesta, la bóveda compra AJOP en la venta para el beneficiario aprobado. El 100% del USDC de esa compra se destina a tesorería. No se genera una nueva asignación de liquidez ni un nuevo ingreso externo. La venta debe estar activa y tener suministro disponible al ejecutar. Las compras públicas pueden consumir esa disponibilidad durante la votación. El bloqueo de principal se mantiene aunque una propuesta no llegue a ejecutarse.

El escenario local usa siete días de votación, dos de demora y cero de quórum adicional sobre el suministro. El operador debe decidir estos parámetros. Con un quórum adicional del 1% del suministro, las propuestas pequeñas podrían resultar imposibles porque la bóveda limita el bloqueo por propuesta a cuatro veces el importe solicitado. La candidata conserva la opción de quórum adicional para evaluación.

## Corrección de disponibilidad de voto

El candidato anterior limitaba los depósitos de cada propuesta a exactamente cuatro veces el importe solicitado. Un titular podía llenar ese límite y abstenerse de votar, impidiendo que otros aportaran votos hasta que venciera la propuesta. Ahora se admiten depósitos adicionales durante la votación. La ejecución sigue exigiendo votos emitidos por al menos cuatro veces el importe solicitado, mayoría favorable y el resto de las condiciones. Cada depósito sigue bloqueado 365 días desde su último incremento y no puede reutilizarse mientras esté bloqueado.

La prueba `testUnvotedDepositCannotBlockOtherVoters` verifica el caso de un depósito completo sin voto seguido de otro depósito con voto. El 20 de diciembre se ejecutó la suite Foundry con 108 pruebas aprobadas, sin fallos ni omisiones, incluyendo las pruebas de bifurcación del bloque Base 72 880 387. Dos RPC coincidieron en el hash `0x1c72ffc0fe1c16ae75e802f56f1d98b1fa357cdeaf03727218ba6a49bf883e54`. Las pruebas de fork solo modificaron el estado local. También pasó la integración aislada de liquidez y DAO.

La [nueva simulación local](ajop-matched-vote-fix-simulation-2026-12-20.json) corresponde al bytecode corregido. La cotización histórica enlazada más abajo se calculó sobre el bytecode anterior y ya venció. Se obtuvo una [nueva cotización de solo lectura](ajop-matched-vote-fix-fee-2026-12-20.json) para el bytecode corregido. El escenario suma 0.000210372761004424 ETH y vence a las 2026-12-20T18:59:55.606Z. La creación se estimó en Base y los demás pasos usan gas de la simulación local. El saldo observado no autoriza gasto. Hay que renovar y verificar la cotización antes de firmar. Los parámetros de gobierno siguen sin aprobar.

## Verificación y límites

Ejecutar `forge test --summary` y, con `ANVIL_BIN` apuntando al ejecutable local de Anvil, `node scripts/test-matched-liquidity-local.mjs`. La prueba de integración crea una cadena local aislada, usa contratos simulados de USDC y router y comprueba compra, reparto, cola y reintento, límite de emisión, liberación del equipo y conciliación del monitor.

Con `BASE_MAINNET_RPC_URL` configurada, `forge test --match-path test/AjopMatchedLiquidityFork.t.sol -vv` ejecuta un ensayo local en un fork del bloque 71 673 943 de Base. Usa el router y la fábrica reales de ese bloque con USDC simulado localmente. Comprueba la creación de la posición LP y el aplazamiento tras un cambio de precio. La prueba opcional de USDC real requiere además `BASE_FORK_USDC_HOLDER`, una dirección pública con saldo en el bloque elegido. Solo en el fork se simula la transferencia de esa dirección. No se emitió una transacción pública.

`BASE_FORK_BLOCK` permite seleccionar otro bloque. El 20 de diciembre se ejecutó la suite completa sobre el bloque finalizado 72 861 175, hash `0x9f491999decbb1ef6a219dc202405813a4efbed06de3522f732b1f06ab08d3e6`, coincidente en dos proveedores públicos. Para la prueba opcional se utilizó la dirección pública `0x1e949f9c1973fbf58062b54efcdf06017bab2993`, encontrada en registros públicos, sin relación comercial atribuida. Pasaron 107 pruebas, sin omisiones, incluida una compra con el contrato USDC de Base y su router real en el fork. Las pruebas de Node del monitor y las herramientas de preparación también pasaron. Este resultado es un ensayo local de la candidata, sin fondos reales.

Las cotizaciones y transacciones sin firmar del modelo anterior dejan de ser válidas para esta candidata. Antes de cualquier firma deben recompilarse y verificarse el bytecode y los argumentos, repetirse la simulación sobre un fork reciente de Base, establecerse los roles y el presupuesto de gas, y obtenerse la autorización de esta distribución. El coordinador inicial no acuña tokens ni abre la venta. La venta nace pausada y su activación requiere al propietario configurado.

## Estimación histórica de costes

La [simulación local](ajop-matched-local-simulation-2026-12-20.json) y la [cotización de solo lectura](ajop-matched-fee-scenario-2026-12-20.json) del 20 de diciembre a las 11:07 UTC estimaron 0,000210740219606926 ETH para crear el coordinador, lanzar el sistema y activar la venta. La cotización expiró a las 11:12 UTC. La creación se estimó por RPC y las otras dos operaciones se basaron en una simulación local. Los parámetros de gobierno del escenario siguen pendientes de aprobación.

La dirección predicha en la cotización corresponde al coordinador, cuya creación no equivale al despliegue del token. No existe una transacción firmada o difundida. El saldo observado de la dirección operadora no establece un presupuesto autorizado. Se requiere una cotización nueva y autorización del gasto aplicable. La cifra excluye liquidez adicional, operaciones posteriores, verificación, compras y variaciones de tarifas.
