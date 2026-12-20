# AJOP · presupuesto de creación y activación

Revisión técnica del 20 de diciembre de 2026. Escenario sin firma. Los valores de gobierno siguen pendientes de aprobación.

## Simulación aislada

[Evidencia de Anvil](ajop-coordinator-simulation-2026-12-20.json) registra una cadena local 8453 sin conexión de escritura a Base. Se compiló con Solidity 0.8.37, optimización 200 y vía IR. Se utilizaron las direcciones confirmadas de Base 1, 2 y 3, con el escenario de 7 días de voto, 2 de demora y 1% de cuórum.

La creación del coordinador consumió 6,642,840 unidades de gas, la llamada de lanzamiento 5,179,315 y la activación local 35,576. Se verificaron las asignaciones iniciales, la bóveda, el propietario de venta y el receptor LP. La venta quedó inicialmente pausada y se reanudó únicamente en la simulación.

## Cotización de referencia

A las 09:15 UTC, dos RPC de Base informaron los bloques 72,838,674 y 72,838,673. El estimador utilizó el mayor coste por paso, márgenes de gas, precio máximo por gas y los límites del oráculo L1 y del operador.

| Paso | Estimación superior del escenario en ETH |
| --- | ---: |
| Crear coordinador | 0.000106252090488008 |
| Crear token y componentes | 0.000082121645269212 |
| Activar venta | 0.000000640395115127 |
| Total | 0.000189014130872347 |

Con la referencia publicada por [Coinbase ETH/USD](https://www.coinbase.com/converter/eth/usd) de 1,550.52 USD por ETH, el total equivalía aproximadamente a 0.29 USD. La cotización caducaba a las 09:20 UTC. El saldo observado entonces cubría el escenario. No se reservó ni gastó dinero.

La creación del coordinador se estimó por RPC en Base. El lanzamiento y la activación usaron el gas medido localmente con un margen del 20%. Se deben simular de nuevo en Base cuando existan sus contratos. Las tarifas pueden cambiar y la cifra excluye inventario de liquidez, operaciones de compradores, verificación y operación posterior.

## Reproducibilidad

Con `ANVIL_BIN` apuntando a un Anvil local, ejecutar `node scripts/simulate-ajop-coordinator-launch.mjs`. El script inicia una cadena aislada en loopback e impersona la dirección únicamente allí.

Para consultar de nuevo el presupuesto, configurar `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` con dos orígenes HTTPS distintos. Ejecutar `node scripts/quote-ajop-progressive-launch.mjs docs/launch/ajop-coordinator-simulation-2026-12-20.json docs/launch/ajop-launch-decisions-2026-12-20.json`. El script rechaza una simulación cuyo bytecode o datos de llamada no coincidan con el código actual. No firma ni transmite transacciones.

La activación comercial sigue requiriendo resolver el inventario de AJOP para liquidez, aprobar el gobierno, revisar el riesgo económico y verificar la custodia y el presupuesto vigentes.
