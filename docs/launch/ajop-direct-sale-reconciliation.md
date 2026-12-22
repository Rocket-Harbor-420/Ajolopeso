# Conciliación de ventas directas AJOP en Base

La herramienta de solo lectura verifica compras del contrato registrado en
`ajop-direct-base-deployment-20261222.json`. No firma ni envía transacciones.
El código corresponde a la venta directa y su bóveda de reparto específicas.
Si se despliega otra versión, hay que revisar sus eventos y reglas antes de usarla.

```sh
node tools/ajop-market-monitor/reconcile-direct-sales.mjs
node tools/ajop-market-monitor/reconcile-direct-sales.mjs 73655947 73686767
node --test tools/ajop-market-monitor/reconcile-direct-sales.test.mjs
```

Sin argumentos consulta los últimos 10 000 bloques finalizados disponibles.
Con dos números permite recuperar un intervalo de hasta 100 000 bloques desde
el lanzamiento. La hora y el bloque del resultado indican la cobertura efectiva.
Después de una interrupción, consulta desde el bloque siguiente al último
conciliado. Un intervalo con error o desacuerdo entre proveedores queda pendiente.

La herramienta contrasta el bloque finalizado entre proveedores, las compras
con el contador acumulado y cada recibo con las transferencias de USDC, la
asignación y la emisión de AJOP. Una transacción con varias compras requiere
revisión manual. Los importes de USDC se expresan en unidades de seis decimales.
El monitor remoto ejecuta esta comprobación cada cuatro horas y sus informes
temporales se eliminan al cumplir 24 horas mediante la limpieza del monitor.

El reparto previsto para esta venta es 50 % bloqueado permanentemente,
25 % al destinatario del equipo y 25 % al presupuesto sujeto a sus reglas de
gobierno. Los eventos por sí solos no prueban que un comprador sea externo ni
que el operador controle cada destinatario. Para reconocer ingresos, conciliar
la contraparte, origen, restricciones, control de la cuenta y recibo comercial.
Los pagos de terceros comprobados y sus evidencias se registran en el libro
financiero autorizado, que se conserva según sus propias reglas de retención.
