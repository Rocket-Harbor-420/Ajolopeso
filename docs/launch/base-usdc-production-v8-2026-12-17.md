# Ajolopeso — aceptación operativa Base USDC

Versión 8, 17 de diciembre de 2026

Responsable José Roberto de la Vega Arvizu

## Despliegue comprobado

El servicio público está disponible en https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site

La API 0.10.0 usa Base Mainnet y USDC nativo. El código de Site corresponde al commit a4ae21160a6f0c4ed956ebb896856315486a252c. La revisión 6 de configuración protege como secreto la URL de RPC que contiene credencial y utiliza dRPC como segundo proveedor. En la comprobación posterior ambos proveedores respondieron y la recepción permaneció pausada. Los proveedores compartidos pueden limitar tráfico y carecen de garantía de disponibilidad.

El panel /merchant permite crear órdenes cuando la recepción está habilitada, consultar y exportar recibos, solicitar devoluciones y verificar transferencias enviadas por separado. El registro contable conserva clasificaciones y costes con idempotencia, referencias de evidencia y un historial de cambios. Las categorías distinguen validación interna, venta externa, donación, subvención, inversión y otros orígenes. Los fondos generales y restringidos se separan. Las cifras netas en USDC descuentan devoluciones confirmadas y costes o compromisos en USDC. Otras monedas se mantienen separadas.

Las clasificaciones dependen de declaraciones del comercio y evidencia independiente. Los importes del informe no representan un saldo de cartera. El informe omite totales si supera 5,000 recibos o costes. Los datos no clasificados quedan separados.

## Acceso

La clave propietaria administra accesos individuales en el panel. Consulta lee órdenes, devoluciones, contabilidad y metadatos de webhooks. Análisis agrega registros contables. Operación crea y cancela órdenes, y solicita o verifica devoluciones. Los accesos individuales no administran personal. Las claves se muestran una vez y se guardan como hashes. La rotación y revocación quedan registradas. El modelo usa claves API individuales, sin sesiones de identidad personal ni autenticación multifactor propia.

## Verificación y recuperación

Pasaron 19 pruebas del servicio y 46 del SDK. Las pruebas de permisos y contabilidad utilizan datos sintéticos. Se verificaron en el servicio los endpoints autenticados de consulta de personal y contabilidad, la página de salud y el panel. La lista de personal y los recibos estaban vacíos.

Un respaldo cifrado de la versión 8 se restauró en SQLite aislado. Incluyó las tablas de contabilidad y personal, con cero registros en ambas. El respaldo local está en el almacén protegido del operador como merchant-api-production-backup-v8-20261217.json.enc. La copia es por tablas y no es atómica. Mantener la clave de recuperación separada y ejecutar comprobaciones de integridad antes de una restauración de producción.

## Pendientes de aceptación

La recepción sigue pausada. El piloto requiere una cartera pagadora distinta de la receptora con 0.01 USDC y ETH para gas en Base. El pagador autorizado revisa y ejecuta la transferencia y firma la asociación. El procedimiento está en scripts/sites-mainnet-pilot.ps1 y en el informe de la versión 6. Una prueba financiada por el operador se registra como interna.

No hay pagos comerciales ni financiación externa acreditados en el servicio. La propuesta enviada a Nodstrike sigue pendiente de respuesta. Los webhooks necesitan un endpoint autorizado y un programador de reintentos. La tarea local de salud registra fallos mientras el usuario esté conectado. Quedan pendientes alertas externas, soporte con responsables y revisión comercial y fiscal.

El servicio no emite AJOP. Emisión, venta y staking requieren parámetros aprobados y aceptación independiente.
