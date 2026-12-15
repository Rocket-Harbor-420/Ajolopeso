# Guía de lanzamiento de AJOP

AJOP es el token propuesto para Ajolopeso. El código público prepara su emisión en Base, una red compatible con Ethereum. La emisión y la venta en la red principal siguen pendientes. Cualquier persona podrá consultar las transacciones públicas y compartir sus observaciones tras el despliegue.

## Qué prepara el contrato

- Una cantidad total fija de AJOP al emitirlo.
- Una parte para el desarrollador, con liberación gradual durante tres años y un primer tramo al cumplirse un año.
- Inventario para venta en USDC nativo de Base y una reserva del 30 % liberada en tres hitos definidos.
- Direcciones públicas para la tesorería, administración, inventario no vendido y demás asignaciones.

Los importes y destinatarios finales, los precios, las fechas y los umbrales requieren una decisión del operador. La venta preparada entrega USDC directamente a la tesorería y carece de una función de devolución. Las compras financiadas por el proyecto también cuentan para los hitos del contrato. Hay que definir cómo se tratarán las devoluciones externas y esas compras antes de fijar los umbrales.

## Cómo seguir el lanzamiento

1. Consulta el [estado público](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ajop-lanzamiento.html) y la [guía técnica](ajop-launch-factory.md).
2. Revisa las direcciones, cantidades y permisos aprobados. Comprueba que el operador pueda recuperar el acceso a las carteras.
3. Calcula las comisiones de la fábrica y de la emisión con esos datos. Autoriza cada transacción antes de enviarla.
4. Una vez desplegado, publica las direcciones, comprueba el código y las asignaciones, y sigue las transacciones de la tesorería.

Las pruebas automatizadas emplean activos locales de prueba. El código publicado por sí solo no acredita una venta, ingresos ni un contrato activo. El precio, la liquidez y el rendimiento futuros no están garantizados.
