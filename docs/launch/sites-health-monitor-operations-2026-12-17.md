# Monitor local de pagos Base

El monitor consulta `/readyz` cada 30 minutos y valida Base 8453, USDC,
dos RPC, esquema, configuración de respaldo y estado esperado de recepción.
Por defecto espera recepción pausada. Una apertura inesperada produce fallo y
solicita una notificación de Windows al cambiar el estado de salud.

La tarea funciona con privilegios limitados durante la sesión interactiva del
usuario. La entrega visual depende de las notificaciones de Windows. El equipo
debe permanecer encendido y conectado. No ofrece vigilancia externa continua.

Para reinstalar en otro equipo Windows, copie `scripts/monitor-sites-production.ps1`
a una carpeta estable del operador y prepare un directorio de registros. Ejecute
`scripts/install-sites-health-monitor.ps1 -MonitorScript RUTA_SCRIPT -LogFile RUTA_LOG -ConfirmInstall`
desde PowerShell 7. El instalador rechaza tareas existentes y ejecuta primero las
pruebas sintéticas. Después compruebe el último resultado con
`Get-ScheduledTaskInfo -TaskName Ajolopeso-Base-Production-Health`.

Tras una activación comercial expresamente autorizada, ajuste la acción de la
tarea para incluir `-ExpectActive` y verifique una ejecución. El monitor no
activa pagos ni envía transacciones. Para detenerlo use
`Disable-ScheduledTask -TaskName Ajolopeso-Base-Production-Health`.
