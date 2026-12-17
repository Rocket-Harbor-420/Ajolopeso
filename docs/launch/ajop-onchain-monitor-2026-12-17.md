# Monitor de contratos AJOP en Base

Fecha 17 de diciembre de 2026. Estado candidato. No hay direcciones de producción
aprobadas en este archivo y el monitor aún no está programado como servicio.

## Configuración

Después de verificar el despliegue, preparar un JSON privado de configuración
con `addresses` para `factory`, `token`, `sale`, `proceeds`, `liquidity`
y `budget`. Incluir `operator`, `lpRecipient`, `expectPaused` y
`maxFinalizedAgeSeconds`. `codeHashes` contiene el keccak256 del bytecode
de ejecución de cada uno de los seis contratos. `dependencyHashes` contiene
los hashes de `usdc` y `router` en Base. Obtener y revisar estos valores
contra los artefactos y las transacciones de despliegue antes de fijarlos.
No incluir claves privadas ni credenciales en el JSON.

Definir dos endpoints HTTPS de Base en `BASE_MAINNET_RPC_URL` y
`BASE_MAINNET_RPC_FALLBACK_URL`. Ejecutar desde la raíz
`node scripts/monitor-ajop-onchain.mjs CONFIG.json`.
La salida contiene el bloque finalizado, el estado y las alertas.
El código de salida es 0 si todo coincide, 1 si hay alertas y 2 si la
consulta o configuración falla. Los endpoints deben ser de proveedores
independientes. El programa solo comprueba que sus orígenes sean distintos.

## Alcance y respuesta

Se comparan las respuestas de dos RPC en un bloque finalizado común y reciente.
Se verifican hashes de código, vínculos entre contratos, suministro, estado de
pausa, saldo del tesoro, liquidez pendiente y saldo del presupuesto. Un saldo
pendiente genera alerta aunque la compra se haya completado. Revisar los eventos
del gestor y la disponibilidad de AJOP antes de intentar una nueva aportación.
Una discrepancia de código o de proveedores requiere detener la activación y
revisar el despliegue. El monitor no firma, pausa ni mueve fondos.

El hash del proxy de USDC no detecta por sí solo cambios de implementación.
El saldo del fondo de presupuesto no demuestra el origen de cada pago. Para
conciliación por transacción, conservar los eventos y recibos de compra,
asignación y ejecución. El monitor no sustituye alertas externas, verificación
de implementaciones de proxies ni una auditoría independiente. Antes de abrir
la venta, conectar la ejecución periódica a un canal de alertas controlado por
el operador y probar la entrega y el procedimiento de pausa.
