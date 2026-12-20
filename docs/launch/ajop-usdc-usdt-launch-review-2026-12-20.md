# AJOP en Base: revisión de compra con USDC y USDT

Operador José Roberto de la Vega Arvizu. Revisión técnica del 20 de diciembre de 2026. Estado candidato local, sin despliegue ni venta abierta.

## Alcance comunicado

El operador eligió Base, compras con USDC o USDT y sin ETH como medio de compra. El precio previamente registrado es 100 AJOP por dólar de stablecoin. ETH sigue siendo necesario para pagar las comisiones de red si no existe patrocinio de gas.

Circle identifica el USDC nativo de Base como `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. La lista oficial de protocolos de Tether consultada el 20 de diciembre no incluye Base. Una representación de USDT en Base puede depender de un puente. Antes de seleccionarla se debe revisar el contrato, emisor, puente, liquidez y riesgos. No basta el símbolo del token.

Fuentes [Base](https://docs.base.org/base-chain/network-information/ecosystem-bridges) y [Tether](https://tether.to/en/supported-protocols/).

## Adaptador opcional

`src/sales/BaseUsdtAjopSwapAdapter.sol` prepara una compra atómica mediante un router de intercambio de salida exacta. Recibe hasta el máximo de USDT indicado por el comprador, intercambia al USDC exacto que cotiza la venta, compra AJOP y devuelve el USDT sobrante. Los permisos del adaptador se limitan al importe de la operación y se revocan dentro de la transacción. Si una etapa falla, revierte la operación completa. El comprador debe aprobar el importe máximo explícito al adaptador.

Se requiere verificar el contrato USDT seleccionado, su representación de seis decimales, el router y la ruta con liquidez real. La cotización debe incluir el máximo en USDT y su vencimiento. La venta y el reparto de tesorería siguen contabilizando USDC recibido. Las diferencias de cambio y comisiones de intercambio se reflejan en el gasto del comprador. El evento del adaptador identifica al comprador final, mientras que el evento de la venta identifica al adaptador.

Este adaptador se despliega por separado después de la venta. No incorpora una dirección USDT predeterminada ni conecta fondos a un puente. Si se desea aceptar USDT de otra red directamente, se requiere diseñar un flujo adicional. Las pruebas locales usan contratos simulados y no acreditan liquidez ni una compra real.

## Distribución y cierre de lanzamiento

El candidato de fábrica exige que el suministro de 42 billones cubra venta, inventario de liquidez equivalente al 25% de la venta, 30% por hitos, 10% de staking, 5% de equipo y otras asignaciones. El 50% de venta más 12.5% de liquidez, 30% de hitos, 10% de staking y 5% de equipo suma 107.5%. El porcentaje de USDC para liquidez es una regla separada de las asignaciones de AJOP.

Una alternativa compatible es 40% venta, 10% inventario de liquidez, 30% hitos, 10% staking, 5% equipo y 5% otra asignación. Es un escenario para decidir. Deben identificarse los beneficiarios del último 5%, las condiciones de cada hito y las direcciones de control. Si se conserva el 50% de venta, hay que rediseñar otra asignación o el origen del inventario de liquidez.

Para producción faltan la selección explícita del activo USDT y router, el manifiesto con roles y calendario definitivos, la estimación conjunta vigente, la verificación del control del operador y la firma física de cada transacción con gasto autorizado. Después del despliegue se verifica el código, se habilita la venta de forma controlada y se concilia una compra real autorizada antes de publicar la opción de compra. La ficha no constituye autorización de gasto.
