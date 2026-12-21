# Ajolopeso · preflight de lanzamiento en Base

Consulta la [diferencia de la ruta DAO](ajop-dao-purchase-gap-20261221.md) antes de revisar la firma. El preflight de creación no comprueba una compra DAO con reparto íntegro a tesorería.

El preflight consulta dos RPC independientes. Comprueba cadena, código del coordinador y desplegador auxiliar, operador, ausencia de token y venta, simulación de `launch`, nonce y saldo. Estima ejecución, tarifa L1 y tarifa de operador. No firma ni transmite transacciones.

## Ejecutar

Desde la raíz del repositorio, con Node.js y las dependencias instaladas, configurar `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` con dos proveedores HTTPS distintos. Ejecutar

```powershell
node scripts/preflight-ajop-coordinator-launch.mjs docs/launch/ajop-launch-approved-20261221.json docs/launch/coordinator-finalized-20261220.json
```

La salida contiene una transacción sin firmar, su estimación y una vigencia de cinco minutos. Preparar otra cotización si vence o cambia el nonce. No publicar credenciales de RPC ni almacenar claves privadas. El archivo de decisiones contiene las direcciones públicas y los parámetros aprobados.

## Revisión del operador

Verificar en la cartera la red Base 8453, el remitente Base 1, el destino del coordinador, el importe nativo cero, los datos de llamada y las comisiones. La operación `launch` crea los contratos y acuña el 10 % inicial, con 5 % libre y 5 % en bóveda para Base 3. La venta queda pausada. La tasa de diseño es 100 AJOP por USDC y el gobierno utiliza siete días de votación, dos días de demora y 1 % de cuórum.

La apertura de ventas es una operación posterior. Antes de abrir, resolver el origen del inventario AJOP para liquidez y verificar los contratos creados, sus roles y el presupuesto. La estimación no garantiza el coste final ni sustituye la confirmación física del operador.

La [observación del 21 de diciembre](ajop-launch-preflight-20261221.json) registra el resultado de la simulación en dos RPC. No acredita emisión ni venta.

## Comprobar la entrega sin firmar

Después del preflight, guarda su salida JSON fuera del repositorio y comprueba el contenido contra las decisiones aprobadas y la dirección del coordinador obtenida de la evidencia de despliegue.

```powershell
node docs/launch/verify-ajop-launch-quote.mjs <cotizacion.json> docs/launch/ajop-launch-approved-20261221.json 0x163665C04D4355dB1424d480e19417a0Ac97f2AB
```

El verificador contrasta red, remitente, destino, importe nativo cero, llamada codificada, hash, nonce, límites de tarifas y vigencia. Comprueba la coherencia del coste declarado y del saldo observado. La comprobación local no autentica por sí sola el origen de la cotización ni consulta de nuevo la cadena. Regenera el preflight con dos RPC antes de revisar la firma si caducó o cambió el estado.

Un saldo observado suficiente no acredita presupuesto autorizado. La salida mantiene `spendingAuthorized: false`. La firma física y la decisión sobre el gasto corresponden al operador. El procedimiento no firma, transmite ni abre la venta.
