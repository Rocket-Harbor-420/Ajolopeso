# Adaptador comercial D1 para el sitio Ajolopeso

Versión 1.0.0, 17 de diciembre de 2026. Proyecto de José Roberto de la Vega Arvizu.

Este paquete conserva el código del adaptador publicado en la versión 603 del sitio Ajolopeso. La publicación permanece pausada y sin credenciales de producción. La ruta reconcilia transferencias directas de USDC en Base; no emite AJOP ni firma transferencias. Las pruebas usan evidencia simulada.

## Instalación y comprobación

Con Node 24 o posterior, ejecuta `npm ci`, `npm test` y `npm run build` desde esta carpeta. El bundle generado se integra antes del código del Worker del sitio. La migración SQL es aditiva y requiere la vinculación D1 `AJOLPESO_DB`. En el manejador del Worker, dirige `/api/v1/production` y sus rutas a `AjolopesoProductionPayments.productionPayments(request, env)`.

Consulta [la guía de operación](docs/production-d1-payments.md) para los parámetros, rutas, controles y recuperación. El archivo `worker/production-payments.mjs` es la fuente del bundle. El código del SDK incluido conserva sus licencias en `worker/vendor`.

## Activación

La configuración del entorno, el control de la cartera receptora y las credenciales deben quedar bajo custodia recuperable del operador. El estado inicial es pausado. Las pruebas en este paquete no acreditan recepción de fondos ni una transacción en Base. Requiere revisión independiente y aceptación operativa antes de activar cobros.
