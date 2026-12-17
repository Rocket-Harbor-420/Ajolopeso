# Ajolopeso — operación comercial Base USDC

Versión 6, 17 de diciembre de 2026
Responsable José Roberto de la Vega Arvizu
Estado de aceptación pendiente de una operación real autorizada

## Servicio publicado

- Servicio https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site
- Salud https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz
- Panel https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/merchant
- API https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/openapi.json
- Consola autenticada https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/operations
- Fuente desplegada a624048d3da8ce139e7d4dbe17f4eb5a55057090, API 0.8.0.
- Base Mainnet, chain ID 8453, USDC nativo con seis decimales. El comprador transfiere directamente al comercio. La API no custodia ni firma movimientos.
- En la verificación del 17 de diciembre la base de datos y el control de recepción respondieron correctamente, con dos RPC saludables. La recepción permaneció pausada.
- El panel permite emitir y consultar órdenes, exportar y solicitar devoluciones completas. Una devolución requiere que el comercio autorice y envíe una transferencia separada. Las devoluciones parciales y las firmas de carteras de contrato aún no están soportadas.
- Los recibos se contrastan con dos proveedores y se verifica finalidad, importe, destinatario y pagador. Una misma transacción no se acredita a dos órdenes. La asociación usa una firma EIP-191 legible y acotada a la orden.

## Evidencia y límites

Se ejecutaron 16 pruebas locales con resultado satisfactorio y una compilación reproducible del servicio. Son comprobaciones de software y no certifican una transacción real. Se provisionó un comercio del proyecto para la dirección pública del operador 0x556cA364EA9512fca9E501349630EfF15f16B9a9.

Se descargó un respaldo cifrado de R2 y se restauró en SQLite aislado. Contenía un comercio y recepción pausada, sin órdenes ni pagos. El respaldo se obtiene por tabla y no constituye una instantánea atómica. Para recuperación de producción hay que pausar recepción, detener la entrega de webhooks y contrastar las tablas antes de migrar a una base aislada y aprobar cualquier restauración sobre producción.

El servicio incluye webhooks firmados con reintentos. No hay endpoint de comercio registrado ni programador de reintentos configurado en el servicio. Antes de usar webhooks, registrar el destino autorizado y configurar el disparador periódico descrito en OPERATIONS.md. La verificación de un webhook exige HMAC, ventana temporal y deduplicación.

El acceso administrativo y el de comercio son credenciales distintas. No existe todavía gestión granular de usuarios individuales. La revisión legal, fiscal y comercial de cada comercio sigue pendiente. No se ha demostrado disponibilidad continua ni una auditoría independiente.

## Piloto real controlado

La transferencia mínima propuesta es 0.01 USDC en Base desde una cartera distinta de la receptora. El pagador necesita ETH en Base para gas. El operador debe controlar ambas carteras o contar con autorización del pagador, confirmar el importe y revisar los datos mostrados por su cartera. Solo el usuario ejecuta la transferencia y la firma de asociación. Una operación financiada por el operador se registra como interna.

El script de piloto está en scripts/sites-mainnet-pilot.ps1. Ejecutarlo bajo la cuenta Windows que creó los archivos DPAPI. No pegar claves ni frases de recuperación en la terminal. Preparar estas variables con las rutas locales del operador.

~~~powershell
$root = Read-Host 'Ruta local de WorkMap'
$ops = Join-Path $root '.secrets/ajolopeso/merchant-api-production-20261216.dpapi.json'
$merchant = Join-Path $root '.secrets/ajolopeso/merchant-api-production-merchant-20261217.dpapi.json'
$pilot = Join-Path $root '.secrets/ajolopeso/pilot-20261217.dpapi'
$common = @{
  OperationsBundle = $ops
  MerchantBundle = $merchant
  PilotFile = $pilot
}
# Sustituir por la dirección pública distinta del pagador autorizado.
$payer = '0xDIRECCION_PUBLICA_DEL_PAGADOR'
.\scripts\sites-mainnet-pilot.ps1 @common -Mode Prepare -ExpectedPayer $payer -ConfirmOpenPilot
.\scripts\sites-mainnet-pilot.ps1 @common -Mode OpenCheckout
# Después de pagar y firmar la asociación en la cartera
.\scripts\sites-mainnet-pilot.ps1 @common -Mode Check
# Si se abandona el piloto
.\scripts\sites-mainnet-pilot.ps1 @common -Mode Pause
~~~

Prepare abre temporalmente la recepción para el comercio del proyecto y crea una orden de 3600 segundos. Check vuelve a pausar tras la confirmación. Si la transacción ya se envió y su estado es incierto, consultar antes de repetir. La URL de checkout contiene un token de acceso en el fragmento y debe compartirse solo con el pagador. El archivo del piloto queda cifrado con DPAPI.

## Recuperación y operación

Los archivos de acceso están fuera del repositorio en .secrets/ajolopeso. Los registros DPAPI están ligados a la cuenta Windows del operador. Verificar recuperación desde esa cuenta y mantener una copia de recuperación protegida y accesible al operador. El respaldo cifrado local está en merchant-api-production-backup-v6-20261217.json.enc. La clave de descifrado se custodia en el paquete de operaciones. Nunca publicar sus valores.

El monitor local de solo lectura Ajolopeso-Base-Production-Health consulta la salud cada 30 minutos mientras el usuario está conectado. Registra resultados en .local-ops/ajolopeso/production-health.jsonl y limita el tamaño del archivo. Un resultado distinto de cero en el Programador de tareas indica fallo. No envía alertas externas. Para detenerlo usar Disable-ScheduledTask -TaskName 'Ajolopeso-Base-Production-Health'.

## Contabilidad y aceptación

No se ha acreditado un pago real en este servicio ni se ha verificado ingreso externo. Una orden, propuesta o saldo del operador no constituye ingreso. Tras el piloto registrar red, hash, bloque, importe, destinatario, pagador, costes y clasificación. Una venta externa requiere identificar la contraparte y comprobar el pago liquidado. Mantener separados los fondos restringidos, compromisos y costes.

Se contactó a Nodstrike mediante su correo comercial para explorar un piloto de integración. La comunicación no implica aceptación ni ingreso. El siguiente paso comercial es dar seguimiento si responde.

La emisión y venta de AJOP, el staking y las reservas siguen como módulos separados. No se han activado mediante este servicio. Requieren parámetros económicos aprobados, controles, revisión aplicable y evidencias propias antes de solicitar fondos.
