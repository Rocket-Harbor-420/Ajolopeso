# Adaptador Cloudflare Workers para el API de comercios

Este adaptador reutiliza `server/merchant-api.js` y `server/postgres-store.js` desde un Worker separado. No modifica ni reemplaza el Worker público del sitio Ajolopeso. La base PostgreSQL se conecta mediante un binding Hyperdrive ya creado y debe existir fuera de este repositorio.

## Estado actual

- Adaptador local: implementado; seis pruebas unitarias con clientes simulados pasan. Wrangler 4.173.1 pudo empaquetar el ejemplo con `deploy --dry-run` (469.93 KiB / 101.51 KiB gzip).
- Smoke del runtime real de Workers con el archivo `wrangler.merchant-api.no-db-smoke.jsonc`: `/healthz` respondió 200 y una ruta comercial sin Hyperdrive respondió 503 `production_database_unavailable`, como exige el modo fail-closed.
- Integración local adicional: PGlite Socket/PostgreSQL wire protocol en puerto local, migraciones actuales aplicadas y Wrangler Workers local conectado por `localConnectionString`; `/readyz` respondió 200 con DB, control de pagos y un RPC oficial de Arbitrum Sepolia saludables. En una segunda base efímera, con intake abierto únicamente en testnet local, el API creó una orden ficticia (`201`), repitió la misma solicitud con la clave idempotente (`200`, misma orden, `replayed=true`) y la consulta del comercio devolvió un solo registro. El entorno productivo siguió sin configurarse.
- Revalidación tras el ajuste del ciclo de conexiones: las mismas rutas HTTP locales volvieron a responder `201` y `200`, mismo ID, `replayed=true`, una orden total; `/readyz` respondió `200`, `databaseHealthy=true`, `paymentControlHealthy=true`, `paymentMode=testnet`, `paymentsPaused=false`, `productionPaymentsEnabled=false`. La orden no incluyó hash de transacción. La configuración sin pausa se usó solo en Worker local y sobre DB en memoria; todos los procesos se cerraron al terminar.
- Configuración de ejemplo: `wrangler.merchant-api.example.jsonc` usa valores de testnet y pausa habilitada.
- No hay ID de Hyperdrive, ruta del API, secreto, proveedor RPC productivo ni base productiva configurados en este checkout.
- No es un endpoint disponible en Internet ni evidencia de pagos reales. PGlite Socket imita el protocolo PostgreSQL sobre una base embebida y en memoria; no sustituye PostgreSQL administrado/producción y no valida el proxy remoto de Hyperdrive. Siguen sin verificarse el binding Hyperdrive real, PostgreSQL administrado, dos RPC Base ni la conciliación mainnet.

## Empaquetar y desplegar una instancia aislada

Desde la raíz `ajolopeso-core`, copia el archivo de ejemplo a `cloudflare/wrangler.merchant-api.jsonc`, conserva el modo `testnet` y la pausa, y sustituye el ID de Hyperdrive solo después de crear una base de staging recuperable. Ejecuta Wrangler con `--config cloudflare/wrangler.merchant-api.jsonc`; el repositorio no fija Wrangler como dependencia ni contiene credenciales Cloudflare.

Antes de configurar secretos o crear un binding, documenta región, proveedor, TLS, rol SQL, backup, restauración, límites de uso, gasto máximo y recuperación del operador. Usa secretos de staging en el gestor de secretos de Cloudflare; no los escribas en JSONC ni en el repositorio. Las migraciones se ejecutan con la utilidad Node existente y una credencial temporal de mínimo privilegio, separada del runtime.

El worker tiene estas variables de entorno:

- Binding `HYPERDRIVE` con el `connectionString` de la base.
- Secreto `CUSTOMER_TOKEN_HMAC_SECRET`, estable y de al menos 32 bytes.
- Secreto `OPERATIONS_BEARER_TOKEN`, requerido si `PAYMENT_MODE=production`.
- `PAYMENT_MODE`, `PAYMENTS_PAUSED` y `MIN_CONFIRMATIONS`.
- RPC HTTPS para testnet o ambos RPC Base, en orígenes distintos, para producción.

No abras el intake: conserva `PAYMENTS_PAUSED=true` y `PRODUCTION_PAYMENTS_ENABLED=false` hasta que se aprueben y verifiquen los gates de lanzamiento. Cloudflare Observability debe quedar configurado para alertar fallos del Worker; este adaptador no expone `/metrics` porque las métricas en memoria por isolate no serían una fuente durable.

## Modelo de conexiones

El adaptador reutiliza un cliente `pg` por solicitud para consultas directas y usa un cliente fijado aparte por transacción. Hyperdrive mantiene su pool del lado de Cloudflare. El cierre de cada solicitud espera que terminen los clientes; `release()` también agenda su cierre mediante `ctx.waitUntil` cuando está disponible. La compatibilidad del modelo con la base productiva y las conexiones remotas todavía requiere staging, incluidas terminación durante transacciones y reintentos.

## Verificación pendiente antes de producción

1. Instalar/fijar Wrangler en el entorno de construcción y comprobar empaquetado con `nodejs_compat`.
2. Crear staging PostgreSQL, binding Hyperdrive y secretos; aplicar migraciones y demostrar backup/restauración.
3. Ejecutar `/readyz`, órdenes, verificaciones, transacciones, pausa durable, reintentos y controles de idempotencia en staging.
4. Configurar cuotas/alertas y observar límites del plan elegido. El plan gratuito puede rechazar solicitudes al superar sus cuotas.
5. Solo tras confirmar el presupuesto de alojamiento y completar controles, crear una configuración de producción aparte con pagos inicialmente pausados.
6. Verificar rutas, dominios, CORS, limitación de tráfico, logs sin secretos, dos RPC Base, destinatario, fondos, custodia y recuperación.

El preflight local de Base mainnet está disponible como `npm run preflight:base-production`. Valida la presencia/formato mínimo de configuración de producción con intake pausado, TLS, dos RPC Base de orígenes distintos, chain ID y bytecode/decimales de USDC nativo. Que un secreto tenga la longitud requerida no prueba que sea la credencial correcta o que pueda conectarse al servicio. Es una consulta de solo lectura: no conecta a PostgreSQL, no envía transacciones y no sustituye el despliegue de la API ni el ensayo de pagos. Su suite se ejecuta con `npm run test:preflight:base-production`.

## Reproducir el ensayo local

`npm run db:local-pglite-socket` inicia una base desechable en memoria en `127.0.0.1:5544`. Aplica el esquema con `server:migrate` usando `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5544/postgres?sslmode=disable` y `PG_SSL=disable`. Luego inicia Wrangler local con el binding de ejemplo, la variable `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` apuntando a esa URL, una variable `CUSTOMER_TOKEN_HMAC_SECRET` solo de prueba de 32+ bytes y el RPC público de Arbitrum Sepolia. Consultar `/readyz` prueba conexión SQL, control persistente y el RPC. Para comprobar creación/idempotencia, provisiona en esa DB un comercio ficticio de Arbitrum Sepolia y conserva su API key solo en memoria; ejecuta dos `POST /v1/merchant/orders` con igual `Idempotency-Key` y luego `GET /v1/merchant/orders`. El resultado esperado es `201`, luego `200` con el mismo ID y `replayed=true`, y un total de una orden. Esta prueba no envía una transacción EVM. Detener ambos procesos deja la base en memoria descartada. Nunca utilizar secretos reales en este ensayo.

La configuración de ejemplo no contiene secretos ni identificadores reales; no desplegarla directamente.
