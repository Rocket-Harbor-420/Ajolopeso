# Checkout comercial · contexto de orden · 21 de diciembre de 2026

Responsable José Roberto de la Vega Arvizu. Estado publicado, recepción general pausada.

## Cambio y evidencia

La [versión 34 del servicio](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/) muestra el nombre registrado del comercio y, cuando se proporciona, el concepto público de la orden. El concepto admite hasta 160 caracteres, se guarda al crear la orden y forma parte de la comprobación de idempotencia. La interfaz lo inserta como texto.

Sites confirmó el despliegue `appgdep_6b288e402644819186ec5e566d5c1812`, con fuente `109135e610353b636774f1b9ed826996f0b8e4d0`. El cambio del repositorio se integró en [PR 149](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/149). La fuente del servicio conserva sus ajustes propios de RPC.

A las 02:26 UTC, `/readyz` respondió HTTP 200 con cadena 8453, USDC, base de datos y dos RPC saludables. La recepción general permanecía pausada. Una lectura de la página de checkout confirmó los campos y el aviso de pausa. No se envió ninguna transacción.

## Verificación y alcance

- El checkout del repositorio pasó 77 pruebas de API y 4 del SDK. Se verificaron los hashes de fuentes y el índice de producción.
- El checkout del Site pasó 71 pruebas antes de publicar. Se cubrieron validación, idempotencia, nombre fijado, presentación como texto y restauración de respaldo.
- El despliegue del servicio no acredita un pago comercial real. Siguen pendientes el piloto autorizado con fondos reales, la conciliación de su recibo y la recuperación independiente del operador.
- La emisión y venta de AJOP permanecen separadas de los pagos comerciales.
