# Ajolopeso · despacho de webhooks alojado

Responsable José Roberto de la Vega Arvizu. Revisión del 20 de diciembre de 2026.

El repositorio público ejecuta `merchant-webhook-dispatch.yml` en el runner estándar `ubuntu-24.04` cada cinco minutos. El servicio recibe únicamente una credencial limitada al despacho de webhooks vencidos ya registrados. La credencial se guarda en GitHub Actions como `AJOLPESO_WEBHOOK_DISPATCH_TOKEN`. La variable `AJOLPESO_WEBHOOK_SCHEDULER_ENABLED` está en `true`. No se almacena el secreto en el repositorio.

El 20 de diciembre se deshabilitó la tarea local `Ajolopeso-Base-Webhook-Dispatch` y se habilitó el flujo alojado. La [ejecución manual](https://github.com/Rocket-Harbor-420/Ajolopeso/actions/runs/50616937063) terminó correctamente con cero eventos reclamados, entregados y fallidos. Esto acredita conectividad y autorización del despacho. Aún falta observar una ejecución iniciada por el calendario y una entrega real a un comercio autorizado.

## Supervisión y recuperación

El calendario alojado puede retrasarse. El respaldo local consulta la última ejecución de calendario exitosa y omite el despacho local si tiene menos de doce minutos. Si la consulta falla o la ejecución es antigua, llama al despachador local. El servidor reclama cada entrega mediante una actualización condicional y conserva su identificador de entrega para deduplicación. Los comercios deben procesar los webhooks de forma idempotente. La tarea local requiere una sesión iniciada y sigue siendo una contingencia.

1. Consultar las ejecuciones de [Merchant webhook dispatch](https://github.com/Rocket-Harbor-420/Ajolopeso/actions/workflows/merchant-webhook-dispatch.yml). Revisar errores y retrasos del calendario, además de los eventos pendientes del panel autenticado.
2. Si el flujo falla, desactivar `AJOLPESO_WEBHOOK_SCHEDULER_ENABLED` antes de habilitar la tarea local. Revisar primero que no haya una ejecución alojada en curso. La tarea local usa una credencial DPAPI del usuario de Windows y requiere su sesión iniciada.
3. Para volver al servicio alojado, validar la credencial limitada tras cualquier rotación del token de operaciones. Deshabilitar la tarea local, activar la variable y ejecutar manualmente el flujo. Comprobar el resultado antes de dar por terminada la transición.
4. No imprimir ni copiar tokens a incidencias, registros o repositorios. Si se sospecha exposición, rotar las credenciales según `cloudflare/merchant-api-base-usdc/OPERATIONS.md`.

GitHub documenta que los runners estándar de repositorios públicos son gratuitos. Los calendarios pueden retrasarse y el flujo no sustituye la verificación de entregas reales. La recepción general de pagos sigue pausada.
