# Ensayo local de la secuencia de lanzamiento AJOP

Fecha 17 de diciembre de 2026. Responsable técnico AJOLOPESO. Revisión interna.

Se ejecutaron las cuatro operaciones en un nodo Hardhat 3.25.0 dedicado,
con EVM Cancun y chain ID 8453. El nodo era local y se detuvo al terminar.
Se instaló código mínimo de prueba en la dirección de USDC para responder
únicamente a `decimals()`. La venta quedó pausada y se observó el evento
`LaunchCreated`. No se simuló una compra ni la provisión de liquidez.

| Operación | Gas estimado local | Gas utilizado local |
| --- | ---: | ---: |
| Fábrica | 7,878,842 | 7,878,842 |
| Gestor de liquidez | 567,481 | 567,481 |
| Bóveda de presupuesto | 831,648 | 831,648 |
| Llamada launch | 5,346,328 | 5,264,077 |
| Total utilizado | | 14,542,048 |

El escenario usa 42 billones de AJOP, 5% para desarrollador con fecha de
desbloqueo configurada, 40% de venta, 10% destinado al gestor de liquidez,
10% para staking, 30% por hitos y 5% para una asignación adicional.
Los plazos, el quórum, las direcciones y los hitos de este ensayo son ejemplos.
El escenario no constituye una aprobación de los parámetros comerciales.

## Reproducción

Compilar con `npm run compile:ajop-launch`. En un directorio temporal aislado,
instalar Hardhat 3.25.0 y crear un proyecto de módulos ES con una red
`{ type: "edr-simulated", chainId: 8453, hardfork: "cancun" }`.
Iniciar un nodo dedicado en `127.0.0.1:18545` y ejecutar
`node scripts/simulate-ajop-launch-local.mjs` desde la raíz del repositorio.
El script modifica el estado del nodo local y usa sus cuentas de prueba.
Detener el nodo al finalizar. Nunca usar estas cuentas en una red pública.

La cifra no incluye tarifas de datos de Base, tarifas del operador ni variaciones
de estado y ejecución en la red real. La estimación de infraestructura de dos
RPC se documenta por separado. Hace falta una configuración de producción
aprobada y una simulación específica en Base antes de solicitar firmas.
