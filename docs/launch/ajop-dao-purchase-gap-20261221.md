# AJOP · diferencia entre la compra DAO propuesta y el código de lanzamiento

Revisión de código del 21 de diciembre de 2026. El [bloque finalizado 73137799](ajop-listing-chain-snapshot-20261221-coinbase.json) registra únicamente el coordinador desplegado. La revisión no firma ni transmite operaciones.

## Recorrido presente

- [El coordinador](../../src/launch/AjopProgressiveLaunchCoordinator.sol) crea el token, la venta, el gestor de liquidez, el presupuesto y la bóveda de cobros en `launch`. El código mostrado carece de una función de actualización de esas implementaciones.
- [La venta](../../src/sales/BaseUsdcAjopProgressiveSale.sol) recibe USDC mediante `buy`, llama a `allocate` y acuña AJOP al comprador. [La bóveda de cobros](../../src/launch/AjopUsdcProceedsVault.sol) retiene 50 % y envía 25 % a liquidez y 25 % al presupuesto.
- [El presupuesto](../../src/launch/AjopStakedBudgetVault.sol) permite votar y ejecutar un pago de USDC al destinatario de una propuesta aprobada. `execute` no compra AJOP ni llama a la venta. Si un destinatario compra después mediante `buy`, esa compra sigue el reparto público.

## Diferencia y decisión

El diseño solicitado para compras financiadas por la DAO destina 100 % de su USDC a tesorería. El coordinador y la venta actuales carecen de una ruta dedicada que aplique ese reparto y acuñe AJOP para el destinatario aprobado.

La simulación de `launch` verifica la creación de los componentes actuales. No demuestra la compra DAO. Antes de presentar esa función como operativa, el operador debe decidir si la primera versión omite esa ruta o si se prepara una versión nueva. El coordinador ya desplegado no permite sustituir su código mediante el procedimiento existente. Una versión nueva requeriría código, pruebas, presupuesto, direcciones y una transacción de despliegue autorizados.

Para la versión nueva, las pruebas de aceptación deben comprobar autorización por propuesta aprobada, transferencia del 100 % a la tesorería retenida, acuñación al destinatario previsto dentro del máximo, prevención de doble ejecución y conservación del reparto público. La bóveda retenida actual carece de vía de retiro. El operador debe confirmar que esa propiedad coincide con el uso previsto del tesoro.
