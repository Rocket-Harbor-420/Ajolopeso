# API de comercios en Cloudflare Workers

Estado al 15 de diciembre de 2026. Adaptador preparado para pruebas. No acredita un despliegue remoto ni pagos reales. El ejemplo mantiene el modo testnet y los pagos pausados.

## Configuración y controles

El Worker usa PostgreSQL mediante el binding HYPERDRIVE. Requiere CUSTOMER_TOKEN_HMAC_SECRET de al menos 32 bytes y, en producción, OPERATIONS_BEARER_TOKEN de al menos 32 bytes. Mantener secretos fuera del repositorio y del archivo de configuración. Configurar dos RPC HTTPS Base de orígenes distintos para producción.

Hyperdrive puede almacenar resultados SQL y no invalida las lecturas cuando hay escrituras. La autenticación, revocación, pausa y conciliación requieren lecturas actuales. Crear o actualizar la configuración del binding con la opción caching-disabled de Wrangler. La documentación de Cloudflare describe el procedimiento en https://developers.cloudflare.com/hyperdrive/concepts/query-caching/ .

El Worker exige HYPERDRIVE_CACHE_DISABLED=true en producción. Es una declaración de configuración, que el Worker no puede comprobar por sí mismo. Antes de establecerla, verificar la configuración real con la API de Cloudflare y repetir la verificación ante cada despliegue o cambio de binding.

Desde la raíz, ejecutar node scripts/verify-hyperdrive-fresh.mjs RUTA_CONFIG con un archivo Wrangler en JSON estricto, el binding concreto HYPERDRIVE y las variables CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN suministradas por el gestor de secretos. El token necesita lectura de la configuración Hyperdrive. El verificador solo realiza GET y devuelve el ID y el estado de caché. Una configuración JSONC con comentarios debe convertirse a JSON estricto sin incluir secretos. Confirmar que el archivo verificado sea el mismo utilizado para desplegar. La comprobación es puntual y requiere control de cambios para detectar modificaciones posteriores.

## Ensayo y activación

1. Ejecutar node --test cloudflare/merchant-api-worker.test.mjs scripts/verify-hyperdrive-fresh.test.mjs y las pruebas del servidor y SDK.
2. Crear una base de staging recuperable y un rol de ejecución de privilegios mínimos. Aplicar migraciones con una credencial separada. Mantener TLS y probar restauración desde una copia cifrada bajo control del operador.
3. Configurar Hyperdrive sin caché y verificar el ID real mediante el verificador. No registrar la cadena de conexión ni credenciales en comandos compartidos o informes.
4. Probar en staging la creación idempotente de órdenes, lectura inmediata, revocación de credenciales, pausa, conciliación y recuperación. Verificar los límites del plan, alertas y la política de facturación antes de desplegar.
5. Preparar un entorno de producción independiente con pagos pausados, dos RPC Base y secretos propios. Ejecutar el preflight y los controles del plan de lanzamiento. El operador verifica la configuración, el presupuesto y la recuperación antes de activar cobros.
6. Hacer una transacción real autorizada, reconciliar el recibo y comprobar alertas. Una prueba pagada por el operador se registra como prueba interna, sin atribuirla a ingresos externos.

## Recuperación

Conservar en el almacén seguro del operador las credenciales y la información de recuperación de Cloudflare y PostgreSQL. Documentar la región, los propietarios, el ID del binding y el procedimiento de restauración sin copiar secretos. Ante un incidente, pausar nuevas órdenes, preservar evidencia, restaurar en una base separada y conciliar antes de reanudar.
