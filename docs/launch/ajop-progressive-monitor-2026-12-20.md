# AJOP progresivo · monitor de operación

Responsable José Roberto de la Vega Arvizu. Versión 1, revisión técnica del 20 de diciembre de 2026. El monitor es una herramienta de lectura. Su prueba local no acredita un despliegue en Base ni una venta.

## Preparación

Después del despliegue autorizado, verificar el código de cada contrato y sus parámetros contra los artefactos reproducibles. Guardar fuera del repositorio público un JSON de operación con los siguientes campos.

- `addresses` con `coordinator`, `tokenDeployer`, `token`, `teamVault`, `sale`, `proceeds`, `liquidity` y `budget`.
- `roles` con `operator`, `operatorRecipient`, `teamBeneficiary`, `lpRecipient` y `saleOwner`. El registro de decisiones identifica los destinatarios previstos. Cotejar las direcciones en el dispositivo antes de firmar.
- `codeHashes` con el Keccak-256 del bytecode de ejecución verificado de cada dirección anterior y de `usdc` y `router`. No confiar en un hash obtenido de una dirección desconocida sin comparar primero el código compilado y sus valores inmutables.
- `launchTransactionHash` con el hash de la llamada exitosa a `launch`, ya finalizada. No usar el hash de creación del coordinador ni el de activación.
- `governance` con `votingSeconds`, `executionDelaySeconds` y `quorumBps` aprobados. `expectPaused` es un booleano y `maxFinalizedAgeSeconds` limita la antigüedad admitida.
- Opcionalmente, `liquidityPlan.maxAdditionalGrossUsdcAtomic` declara el volumen bruto adicional que se desea cubrir, expresado como cadena de unidades mínimas de USDC. Por ejemplo, `"100000000"` representa 100 USDC. Debe ser positivo y divisible entre cuatro. El valor requiere una decisión operativa explícita y no constituye un límite impuesto a la venta.

Las credenciales RPC se configuran en el entorno como `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL`, con dos orígenes HTTPS distintos. No incluir claves, semillas ni URLs privadas en el informe.

## Ejecución

```sh
node scripts/monitor-ajop-progressive.mjs /ruta/segura/ajop-monitor.json
```

La salida identifica el bloque finalizado común y las alertas. El código de salida es 0 si las comprobaciones pasan, 1 si hay alertas y 2 si faltan datos o falla la lectura. Configurar las alertas operativas para ambos códigos distintos de cero. Ante discrepancias, revisar los dos proveedores y los eventos antes de decidir una pausa con el propietario de la venta.

El monitor contrasta los vínculos y roles, las dos acuñaciones iniciales mediante el recibo de lanzamiento, el suministro derivado de las ventas, la bóveda del equipo, el saldo del tesoro, las colas de liquidez y los parámetros de gobierno. Una cola pendiente puede requerir inventario AJOP y revisión de la posición. La lectura del hash de un proxy no detecta por sí sola cambios en su implementación. El monitor tampoco acredita control físico de Ledger ni la independencia real de los proveedores.

La salida `liquidityCoverage` calcula el inventario AJOP requerido para la cola y, cuando se declara un plan, para el 25% del volumen bruto adicional a la tasa fija de la venta. Sin plan, la suficiencia del inventario queda sin evaluar. Un resultado correcto del monitor sin plan tampoco acredita preparación de liquidez. La cobertura calculada no demuestra que el mercado automatizado acepte los importes ni que se hayan creado posiciones LP.

## Verificación del coordinador

Después de confirmar la creación del coordinador, preparar un JSON con `operator`, `deployer` y `transactionHash`, todos datos públicos. Ejecutar `node scripts/verify-ajop-coordinator-deployment.mjs /ruta/segura/coordinator.json` con los dos RPC configurados. La herramienta exige una creación finalizada cuyo código de creación coincide con una compilación actual. Compara el bytecode de ejecución del coordinador y del desplegador auxiliar, incluyendo las direcciones inmutables, y comprueba sus roles. Un resultado correcto acredita ese primer paso y no acredita la emisión ni la apertura de la venta.

Las propuestas de creación del router comercial y del coordinador pueden indicar la misma dirección prevista cuando comparten desplegador y nonce. Antes de firmar, elegir el orden, confirmar la primera operación y recalcular la siguiente. No reutilizar la dirección prevista en una cotización anterior.

## Verificación de ingeniería

`node --test scripts/monitor-ajop-progressive.test.mjs` cubre discrepancias, roles, hashes, suministro, liquidez y recibos. Con `ANVIL_BIN` configurado, `node scripts/simulate-ajop-coordinator-launch.mjs` contrasta el monitor con contratos locales reales antes y después de la activación. Solo en esa simulación se sustituyen la finalidad de Base y las dependencias USDC y router. No se envía ninguna transacción a Base.
