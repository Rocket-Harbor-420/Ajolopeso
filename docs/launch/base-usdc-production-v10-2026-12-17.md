# Ajolopeso — operación Base USDC
Versión 10, 17 de diciembre de 2026

Responsable José Roberto de la Vega Arvizu

La versión publicada usa el commit 7f125f3729174c7f26d2451605589c203208a184 y el despliegue appgdep_6b23457f534481919b235408d96d5f31. El servicio está disponible en https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site

Cada solicitud RPC de verificación tiene un límite de seis segundos. Los errores de transporte se presentan sin detalles del proveedor. Pasaron 21 pruebas del servicio, incluida la comprobación del límite y la redacción de errores. La salud publicada confirmó Base 8453, base de datos y dos RPC saludables. La recepción permaneció pausada.

Se conservan las funciones de la versión 9, incluidos contabilidad, permisos por rol, respaldos y despacho programado. Los monitores locales dependen de una sesión de Windows activa. El despacho no ha entregado eventos comerciales reales. El respaldo restaurado corresponde a la versión 8 y la versión 10 no cambia el esquema.

Falta una transferencia mainnet mínima autorizada desde una cartera distinta a la receptora, su asociación firmada y conciliación completa. El pago interno no cuenta como ingreso externo. También falta obtener y verificar un cliente externo. Consultar scripts/sites-mainnet-pilot.ps1 y el informe de la versión 6. La emisión AJOP permanece separada y requiere parámetros aprobados.
