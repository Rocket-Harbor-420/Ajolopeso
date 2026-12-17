# Piloto Base USDC publicado

El 17 de diciembre de 2026 se publicó la versión 19 del servicio de pagos de
Ajolopeso. La fuente de Sites parte de la versión 18 y conserva sus interfaces.
El commit de la versión 19 es `04166881cdec64df35c6142f5573347d0afeb2a5`.

## Evidencia

- Servicio público: https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site
- Sites confirmó la publicación `appgdep_6b23a17d483c8191a623904b51282576`.
- `/readyz` respondió `ok: true`, `pilotSchemaReady: true`, dos RPC sanos,
  base de datos disponible y recepción global pausada.
- Las 42 pruebas locales pasaron sobre la fuente exacta publicada.
- Se creó un respaldo cifrado del D1 real y se restauró en SQLite aislado.
  La restauración confirmó integridad de claves externas, registros de pago y
  eventos. El respaldo contiene un comercio y cero órdenes y pilotos. La
  copia cifrada está en el almacén local del operador, archivo
  `merchant-api-production-backup-v19-20261217.json.enc`.
- No se transfirieron fondos ni se abrió la recepción global. El respaldo no
  demuestra por sí solo que el operador haya recuperado acceso independiente
  desde otro equipo o cuenta de Windows.

## Handoff del pago mínimo

Se necesita una dirección pública de pagador controlada y autorizada, distinta
del destinatario del comercio `0x556cA364EA9512fca9E501349630EfF15f16B9a9`.
El pagador debe disponer de 0.01 USDC nativo y gas ETH en Base. Verificar saldo,
red, destinatario y coste antes de solicitar su firma. La orden individual
vence en una hora y no abre el acceso general. El operador firma en su cartera.
El script `scripts/sites-mainnet-pilot.ps1` del repositorio principal prepara
la orden y conserva su token en un registro cifrado con DPAPI. Usar `Check`
para verificar la conciliación y `Pause` para cerrar todos los pilotos si se
abandona la operación. Una transferencia interna se registra como tal.

Antes de crear la orden, `Prepare` ejecuta
`node scripts/preflight-base-usdc-pilot.mjs <direccion-publica-del-pagador>`.
La comprobación consulta dos RPC, compara saldos en un bloque finalizado y
simula la transferencia exacta de 0.01 USDC. También estima el gas de ejecución.
La cartera debe mostrar y confirmar la comisión total, incluidos los costes de
datos de Base. La comprobación no firma, transmite ni autoriza gastos.
