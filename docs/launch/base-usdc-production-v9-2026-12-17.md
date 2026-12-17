# Ajolopeso — operación Base USDC
Versión 9, 17 de diciembre de 2026

Responsable José Roberto de la Vega Arvizu

## Estado publicado

La API 0.11.0 está publicada en https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site
El commit de origen del sitio es e4c6830f31fba82cd46704100bec16b9723a7749. El despliegue registrado es appgdep_6b234388ffd88191a6b6e2b67b9c7ef4. El flujo utiliza transferencias directas de USDC nativo en Base Mainnet. No emite AJOP ni requiere un contrato propio para cobrar.

## Operación y seguridad

La ruta de despacho de webhooks usa una credencial derivada con alcance exclusivo. No permite administrar comercios ni abrir la recepción de pagos. La tarea local Ajolopeso-Base-Webhook-Dispatch se ejecuta cada 15 minutos con el usuario conectado. La ejecución comprobada devolvió cero entregas y cero errores porque no había eventos pendientes. Aún falta registrar un destino autorizado y verificar una entrega real.

La tarea Ajolopeso-Base-Production-Health comprueba salud cada 30 minutos. El monitor solicita una notificación de Windows ante cambios de salud. La prueba de la función de notificación terminó correctamente. La visualización depende de la sesión y configuración de Windows. No es un sistema de alertas externo ni de alta disponibilidad.

La credencial de despacho se guarda con DPAPI para el usuario local. Debe regenerarse al rotar la credencial de operaciones. Los procedimientos de instalación están en scripts/install-sites-webhook-dispatch.ps1 y scripts/dispatch-sites-webhooks.ps1.

## Evidencia y límites

Pasaron 20 pruebas del servicio. Se verificó el despacho contra el servicio publicado sin eventos pendientes. La recepción comercial permanece pausada. No se ha demostrado un pago real de extremo a extremo ni ingreso externo. La copia cifrada de la versión 8 fue restaurada en SQLite aislado. La versión 9 no agrega tablas.

Para activar el piloto, el operador debe indicar una cartera pagadora distinta de la receptora con USDC y ETH de gas en Base. El pagador confirma y firma su transferencia y la asociación a la orden. Se debe conciliar el recibo y cerrar el piloto. Una prueba pagada por el operador se clasifica como interna. Consultar scripts/sites-mainnet-pilot.ps1 y el informe de la versión 6.

Persisten las limitaciones del alojamiento, los RPC compartidos, la operación local de las tareas programadas y las decisiones comerciales y fiscales. La emisión AJOP y sus parámetros requieren aceptación independiente.
