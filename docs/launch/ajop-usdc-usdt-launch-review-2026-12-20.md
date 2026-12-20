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

## Evidencia de ruta en Base

La revisión de solo lectura identificó el USDT puenteado `0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2`, cuyo `l1Token()` apunta al USDT de Ethereum. Dos RPC coincidieron en el bloque finalizado 72803663 y en los hashes de código, el par y sus reservas. El par directo consultado con el router `0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24` fue `0x6B2a379F803923542047aC2c7f268FFe7989D869`. La cotización para recibir 1 USDC fue 1.006710 USDT. Las reservas observadas fueron aproximadamente 314 unidades de cada activo. La profundidad es reducida y los precios varían.

La evidencia completa se encuentra en `base-usdt-route-review-2026-12-20.json`. Repetir con `npm run review:ajop-usdt-route`. El resultado no autoriza el uso del activo puenteado. Los datos de un bloque finalizado tampoco garantizan una cotización ejecutable. La interfaz debe renovar el precio antes de firmar.

## Preparación de integración

`npm run compile:ajop-usdt-adapter` produce el ABI y bytecode reproducibles. `node scripts/prepare-ajop-usdt-adapter.mjs CONFIG.json` prepara datos sin firma cuando la venta ya existe. La configuración pública exige `operatorReviewedRoute`, `usdt`, `router`, `sale`, `deployer`, `saleRuntimeKeccak256` y `routerRuntimeKeccak256`. También exige `usdtRuntimeKeccak256`, `usdcRuntimeKeccak256`, `factory`, `factoryRuntimeKeccak256`, `pair` y `pairRuntimeKeccak256` para fijar la ruta revisada. El script rechaza cambios en cualquiera de esos componentes. Los hashes de proxies no prueban que su implementación no haya cambiado, por lo que el operador debe revisar también sus administradores e implementaciones antes de firmar. No incluir claves. La estimación del adaptador se realiza por separado después de comprobar la venta desplegada.

El SDK exporta `@ajolopeso/pay-widget-prototype/ajop-sale-checkout`. `prepareAjopPurchase` verifica Base, código de venta y adaptador, estado de venta, saldo y límites, y devuelve solicitudes de cartera sin enviarlas. Requiere un manifiesto con direcciones y hashes de los contratos realmente desplegados. Para USDT pide un máximo explícito y un vencimiento de hasta 15 minutos. La cartera debe revisar cada aprobación y compra. No hay direcciones de producción publicadas por este módulo.

La interfaz reutilizable `@ajolopeso/pay-widget-prototype/ajop-sale-element` exporta `mountAjopSaleCheckout(elemento, { manifest, provider })`. Requiere un manifiesto de despliegue verificado y un proveedor EIP-1193, como MetaMask. Presenta el importe, el máximo de USDT y la cuenta antes de cada solicitud. Cada aprobación y compra requiere un clic y una confirmación en la cartera. Si el resultado de una operación es incierto, la interfaz pide comprobarla antes de recargar. La función devuelve una limpieza para desmontar la interfaz. La aplicación anfitriona debe publicar las condiciones comerciales y el manifiesto verificado junto a la interfaz antes de habilitarla. El módulo no publica una venta ni incluye direcciones ficticias.

`node scripts/prepare-ajop-factory-handoff.mjs --operator DIRECCION --deployer DIRECCION` genera una transacción de creación sin firma tras recompilar y contrastar dos RPC. La ficha caduca a los cinco minutos y cubre únicamente la fábrica. Se requiere verificar control, nonce, límite de gasto y datos en el dispositivo antes de firmar. El token y la venta requieren una operación posterior independiente.

## Distribución y cierre de lanzamiento

El candidato de fábrica exige que el suministro de 42 billones cubra venta, inventario de liquidez equivalente al 25% de la venta, 30% por hitos, 10% de staking, 5% de equipo y otras asignaciones. El 50% de venta más 12.5% de liquidez, 30% de hitos, 10% de staking y 5% de equipo suma 107.5%. El porcentaje de USDC para liquidez es una regla separada de las asignaciones de AJOP.

Una alternativa compatible es 40% venta, 10% inventario de liquidez, 30% hitos, 10% staking, 5% equipo y 5% otra asignación. Es un escenario para decidir. Deben identificarse los beneficiarios del último 5%, las condiciones de cada hito y las direcciones de control. Si se conserva el 50% de venta, hay que rediseñar otra asignación o el origen del inventario de liquidez.

Para producción faltan la selección explícita del activo USDT y router, el manifiesto con roles y calendario definitivos, la estimación conjunta vigente, la verificación del control del operador y la firma física de cada transacción con gasto autorizado. Después del despliegue se verifica el código, se habilita la venta de forma controlada y se concilia una compra real autorizada antes de publicar la opción de compra. La ficha no constituye autorización de gasto.
