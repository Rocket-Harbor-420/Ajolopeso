# AJOP · transparencia económica y estado de producción

[English version](tokenomics-en.md) · [Mandato operativo](operations/operating-role.md)

Actualización del 22 de diciembre de 2026. Ajolopeso fue creado por José Roberto de la Vega Arvizu. Esta página describe los contratos y la lectura indicada. No constituye una oferta de venta.

## Contratos en Base

El token [AJOP](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B#code) y el [coordinador directo](https://basescan.org/address/0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D#code) están desplegados en Base Mainnet, cadena 8453. El coordinador anterior conserva su dirección e historial y no es el token.

La [lectura finalizada](launch/ajop-base-components-finalized-20261222.json) del bloque 73698373 registra la venta [habilitada](https://basescan.org/address/0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6#code), una tasa de 100 AJOP por USDC y cero USDC recibidos en ese bloque. La emisión inicial era de 4 200 000 000 000 AJOP. Consulta [la verificación de código](launch/ajop-basescan-linked-verification-20261222.md) y [el despliegue](launch/ajop-direct-base-deployment-20261222.json) para los identificadores y límites de la evidencia.

## Suministro y distribución

| Destino | Cantidad máxima | Condición |
| --- | ---: | --- |
| Operador | 2 100 000 000 000 AJOP | 5 % inicial transferible |
| Equipo | 2 100 000 000 000 AJOP | 5 % en [bóveda](https://basescan.org/address/0xE84F33B2265f39912516Cc2B7ac8bc73bf70B096#code), liberable cuando se alcance el suministro máximo |
| Compras | 37 800 000 000 000 AJOP | 90 % para emisión progresiva mediante compras |
| Máximo absoluto | 42 000 000 000 000 AJOP | Límite del contrato |

## Distribución del USDC

El [contrato de reparto](https://basescan.org/address/0xB368Ea934086E781140d2b6Fc5B8bFD6283A021F#code) retiene el 50 % del USDC recibido sin función de retiro, transfiere el 25 % al destinatario del equipo y el 25 % a la [bóveda de proyectos](https://basescan.org/address/0xda8D8a4E3E2420684488E5560C460aCbc6Edc263#code). El coordinador directo no aporta USDC ni AJOP a un pool de liquidez. El código desplegado no incluye una ruta separada para compras DAO que envíe el 100 % a tesorería.

## Gobierno del presupuesto

La bóveda contempla siete días de votación, dos días de demora y un cuórum del 1 % del suministro total en el bloque de referencia. La votación utiliza poder delegado registrado antes de la propuesta. Los participantes pueden bloquear AJOP para una propuesta durante 365 días desde su último depósito, sin recompensa de staking. El bloqueo requerido equivale a cuatro veces el importe solicitado convertido a AJOP a la tasa de diseño. La ejecución exige saldo, votos y bloqueo suficientes conforme al contrato.

## Valoración y riesgos

El equipo comunicó USD 240 000 como estimación de capitalización. No se ha corroborado con precio de mercado y suministro circulante. A la tasa de diseño de 0,01 USDC por AJOP, el máximo implica una valoración totalmente diluida teórica de 420 000 000 000 USDC. Esa tasa no acredita un precio de mercado ni capital recibido.

Los contratos pueden contener errores. La disponibilidad de liquidez, el precio de reventa, la clasificación jurídica y la aceptación por exchanges requieren verificaciones independientes. Las transacciones en cadena pueden ser irreversibles.

## Código y evidencia

- [Reparto directo](../src/launch/AjopDirectProceedsVault.sol)
- [Coordinador](../src/launch/AjopDirectLaunchCoordinator.sol)
- [Gobierno del presupuesto](../src/launch/AjopStakedBudgetVault.sol)
- [Token progresivo](../src/tokens/AjolopesoProgressive.sol)
