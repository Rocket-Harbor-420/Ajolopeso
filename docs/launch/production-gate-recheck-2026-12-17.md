# Revisión de preparación del 17 de diciembre de 2026

## Estado observado

La API pública respondió 200 en /healthz y /readyz. Reportó modo producción, Base 8453, USDC, base de datos y control de pagos saludables, dos RPC saludables y recepción pausada. Estas respuestas reflejan el estado declarado por el servicio en el momento de consulta. No acreditan un pago ni una restauración completa.

## Cambio local

El adaptador Cloudflare ahora transmite a la API la configuración opcional del router usando BASE_USDC_ROUTER_ADDRESS y BASE_USDC_ROUTER_RUNTIME_SHA256, las mismas variables que Node. Sin configuración conserva la ruta directa. Una configuración parcial, inválida o fuera de producción falla de forma cerrada. Las nueve pruebas del adaptador pasaron localmente. Este cambio aún no está desplegado.

## Controles pendientes

- Confirmar roles y recuperación efectiva con el operador para cualquier contrato que se despliegue. El router opcional sigue sin desplegar y su configuración no se ha activado.
- Verificar recuperación desde un respaldo del entorno publicado, disponibilidad de soporte y alertas con responsables.
- Completar revisión comercial, privacidad, devolución y condiciones de activación aplicables.
- Después del fondeo y autorización correspondiente, realizar y conciliar una operación mínima real y verificar sus costes y controles. La recepción permanece pausada.
- El cuadro maestro de AJOP y sus beneficiarios requieren conciliación antes de definir un mint. El 30% por hitos permanece como asignación confirmada, con mecanismo y métricas pendientes.

No se enviaron fondos ni se firmaron transacciones durante esta revisión.

## Vigilancia externa de la API candidata

El flujo `public-service-monitor.yml` comprueba también `/healthz` y `/readyz` del candidato Sites con el perfil `sites`. Espera la recepción pausada y falla si cambia el estado esperado. La ejecución programada cada seis horas se habilita desde la rama predeterminada cuando se incorpore allí este cambio. Antes de activar cobros se debe actualizar explícitamente el estado esperado del monitor y revisar la alerta resultante. El monitor no verifica cobros ni sustituye las alertas de incidentes o el envío de webhooks.

## Despacho hospedado opcional

`merchant-webhook-dispatch.yml` ofrece un programador de GitHub Actions cada cinco minutos para webhooks ya registrados. Queda desactivado salvo que el operador configure la variable de repositorio `AJOLPESO_WEBHOOK_SCHEDULER_ENABLED=true` y el secreto `AJOLPESO_WEBHOOK_DISPATCH_TOKEN` con el token limitado al despacho descrito en `cloudflare/merchant-api-base-usdc/OPERATIONS.md`. Nunca usar el bearer administrativo. El flujo programado requiere estar en la rama predeterminada. Antes de habilitarlo, verificar la custodia y rotación del token, detener el programador local y confirmar una ejecución manual sin errores. GitHub puede retrasar las ejecuciones programadas, por lo que cinco minutos no constituye un SLA. La conciliación del router conserva su requisito separado de ejecución por minuto. No se provisionó el secreto ni se activó este programador durante esta revisión.
