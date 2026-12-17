# Recuperación de pagos de producción

17 de diciembre de 2026 · Responsable José Roberto de la Vega Arvizu

## Cambio de candidato

El respaldo anterior incluía pedidos de comercio y sus comprobantes, pero omitía
las tablas de la ruta comercial de producción y el registro compartido de hashes.
Una recuperación de ese respaldo no podía acreditar la conservación de esas
órdenes ni la prevención de doble asignación entre rutas.

El contenido cifrado v2 captura en el mismo lote D1 el control de producción,
su historial, las órdenes y el registro compartido cuando existe el esquema
de producción. Un esquema parcial impide crear el respaldo. La ruta de
producción habilitada exige que las cuatro tablas existan.

El simulacro aislado restaura las migraciones y comprueba que el registro
coincide con las reclamaciones de comercios, reembolsos y producción. Rechaza
órdenes confirmadas incompletas y registros inconsistentes. Para respaldos v1
anteriores reconstruye las reclamaciones disponibles y rechaza conflictos.
Los respaldos v1 no contienen las órdenes de producción omitidas y no sirven
para recuperarlas. El cifrado del sobre conserva su formato v1.

## Validación y activación

Ejecutar las pruebas de Cloudflare desde la raíz con
`npm --prefix cloudflare/merchant-api-base-usdc test`. Las pruebas usan datos
sintéticos en SQLite y almacenamiento local. Para activar pagos se necesita
publicar el candidato revisado, crear un respaldo cifrado nuevo del entorno,
restaurarlo de forma aislada con la clave bajo custodia del operador y verificar
órdenes, controles, reclamaciones y estado de pausa. Antes de cualquier
reactivación, el operador debe revisar el estado restaurado y autorizarla.
Este cambio no despliega ni activa pagos.

El manifiesto de fuente se actualiza para identificar este candidato corregido.
La versión anterior permanece identificable en el historial Git. El manifiesto
no concede autorización de despliegue ni acredita una restauración de producción.
