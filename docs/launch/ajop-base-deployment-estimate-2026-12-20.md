# AJOP · Escenario Base con USDT puenteado

Consulta de solo lectura del 20 de diciembre de 2026. Esta alternativa requiere que el operador acepte expresamente la representación puenteada de USDT. No hay despliegue ni autorización de gasto implícitos.

## Dependencias

| Recurso | Dirección en Base mainnet, chain ID 8453 |
|---|---|
| USDC nativo de Circle | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| USDT puenteado desde Ethereum | `0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2` |
| Uniswap V2 Router02 | `0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24` |
| GasPriceOracle | `0x420000000000000000000000000000000000000F` |

Base documenta el USDC nativo en su [guía de puentes](https://docs.base.org/base-chain/network-information/ecosystem-bridges). [Uniswap](https://developers.uniswap.org/docs/protocols/v2/deployments) publica el router. La representación de USDT en Base es puenteada y no está incluida como emisión nativa en la [lista de Tether](https://tether.to/en/supported-protocols/). Su identidad se contrastó con [CoinDesk](https://www.coindesk.com/price/usdtbase) y lecturas de código y decimales en dos RPC. Requiere evaluar el riesgo del puente y la aceptación de los usuarios y plataformas.

## Estimación

| Creación | Gas estimado | Límite con margen del 20 % |
|---|---:|---:|
| Gestor de liquidez | 1 328 964 | 1 594 757 |
| Distribución AJOP | 2 279 444 | 2 735 333 |

Los RPC de Base y PublicNode observaron 6 000 000 wei por gas y estimaron un total de **0.000026046529512115 ETH** para ambas creaciones. El total incorpora el coste de ejecución con margen, el coste de datos L1 y la tarifa del operador consultados en el oráculo. Los bloques fueron 72843364 y 72843373. La tarifa del operador observada fue cero. Las tarifas pueden cambiar y no constituyen un límite aprobado.

Ambos RPC devolvieron el contrato USDT de Ethereum como `l1Token` del USDT puenteado y el puente estándar de Base como `l2Bridge`. El `factory()` del router coincidió con la fábrica V2 publicada por Uniswap para Base.

La estimación usa roles y parámetros ilustrativos. Excluye vinculación, provisión de AJOP y stablecoins, creación o financiación de pools, activación y operaciones posteriores. La venta comienza pausada. No se firmó ni difundió ninguna transacción. Véase la [comparación Ethereum](ajop-ethereum-deployment-estimate-2026-12-20.md).

### Actualización tras validar la vinculación

El gestor ahora comprueba que la venta apunte al propio gestor y utilice los mismos USDC y USDT antes de aceptar la vinculación irreversible. La prueba local incluye una venta incompatible y un intento de vinculación sin permisos. La simulación de lectura del 20 de diciembre a las 09:44 UTC estimó 1 403 418 gas para crear el gestor y 2 279 444 para la venta. Con margen del 20%, precio observado de 6 000 000 wei y tarifas de datos L1 consultadas, el total orientativo fue **0.000026582690500689 ETH** en el primer RPC. La tarifa de operador observada fue cero. La estimación anterior corresponde a la versión previa del gestor. El coste de vinculación y las demás operaciones sigue excluido.

## Reproducción

Desde la raíz con las dependencias instaladas, ejecuta `node scripts/estimate-ajop-governed-base-readonly.mjs --from=0xDIRECCION_PUBLICA --accept-bridged-usdt`. El indicador habilita únicamente esta simulación. La salida contiene fuentes y hashes de código, bloques, gas y tarifas del oráculo. El script restringe los métodos RPC a lectura y no dispone de firma ni difusión.

## Paquete de revisión sin firma

`scripts/prepare-ajop-base-unsigned.mjs` recibe `--config=RUTA_LOCAL_JSON`. El JSON requiere `chainId` igual a `8453`, `acceptBridgedUsdt` igual a `true`, las direcciones públicas `deployer`, `operator`, `saleOwner`, `managerOwner`, `treasury` y `lpRecipient`, y las cadenas decimales `votingPeriodSeconds`, `maxStablePerCallUsd`, `maxFeePerGasWei`, `maxPriorityFeePerGasWei` y `creationGasBudgetWei`. Utiliza valores aprobados por el operador. Nunca incluyas secretos.

El programa genera dos transacciones sin firma y la llamada posterior de vinculación. Comprueba la identidad del puente y del router, el nonce y el presupuesto indicado. Calcula el coste estimado al límite de tarifa L2 e incorpora las tarifas de datos L1 y del operador que devuelve el oráculo. Estas dos últimas pueden cambiar y quedan fuera del límite `maxFeePerGas`. Revisa el coste y las direcciones inmediatamente antes de firmar. La llamada de vinculación, la liquidez y la activación requieren presupuestos separados.

Se probó con parámetros sintéticos en Base mainnet mediante RPC de lectura. La generación produjo dos transacciones sin firma y rechazó tanto un presupuesto insuficiente como la falta de aceptación explícita del USDT puenteado. Las direcciones previstas dependen del nonce y carecen de validez como contratos publicados hasta que se confirmen las creaciones.
