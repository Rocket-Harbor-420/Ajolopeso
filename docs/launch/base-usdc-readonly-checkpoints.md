# Revisión de entradas USDC en Base

El escáner consulta eventos de transferencia al receptor configurado en
`scripts/scan-base-usdc-incoming.mjs`. Solo realiza lecturas. Una coincidencia
de eventos no identifica por sí sola una venta ni acredita ingresos.

## Continuar un intervalo

Configura `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` en el
entorno del proceso con dos proveedores HTTPS distintos. Evita guardar claves
de proveedores en el repositorio o en el historial de la terminal.

```powershell
node scripts/scan-base-usdc-checkpoint.mjs <checkpoint-anterior.json> <archivo-nuevo.json>
```

El archivo anterior debe registrar acuerdo completo de ambos proveedores,
cadena Base, receptor, USDC y el hash del bloque finalizado. El programa vuelve
a verificar ese hash en ambos proveedores antes de consultar el siguiente
intervalo. Cada ejecución cubre como máximo 20,000 bloques. La salida se crea
sin sobrescribir archivos existentes y omite las rutas y claves de los RPC.
Las consultas usan ventanas de 100 bloques por defecto. Si ambos proveedores
admiten ventanas mayores, se puede indicar un tercer argumento entero de 1 a
1000 para ajustar el tamaño de cada consulta.

Si hay desacuerdo o rangos incompletos, el resultado queda marcado con
`agreed=false` y el proceso termina con error. No uses ese archivo como nuevo
checkpoint. Revisa la causa antes de repetir la consulta. Para registrar un
ingreso, concilia cada evento con su orden, contraparte y evidencia comercial.
