# Revisión de liquidez AJOP en una bifurcación de Base

Fecha 17 de diciembre de 2026. Responsable técnico AJOLOPESO.
Estado candidato para revisión del operador. Sin despliegue ni auditoría externa.

## Problema observado

Exigir que el router acepte exactamente la proporción inicial puede bloquear
compras después de que cambie el precio del pool. Un tercero puede modificar
esa proporción mediante un intercambio.

## Comportamiento propuesto

El gestor intenta aportar la parte de liquidez en la compra, con un mínimo
del 99% de cada importe deseado. Si el router falla o no cumple el límite,
la suboperación revierte y el USDC queda registrado como pendiente. La compra
puede completarse. Cualquier dirección puede llamar a `retry()`, que utiliza
el saldo pendiente y el destinatario LP fijo. Un intento parcial deja el USDC
no utilizado en la cola. Los eventos permiten seguir cada resultado.

El 99% es un parámetro propuesto para revisión. El límite se refiere a las
cantidades deseadas a la tasa de venta de 100 AJOP por USDC. No garantiza
que el precio de mercado coincida con esa tasa. Si el precio permanece fuera
del límite o falta AJOP, los fondos pueden quedar pendientes indefinidamente.
El contrato carece de retiro de emergencia. El operador debe decidir cómo
financiar reposiciones, vigilar la cola y responder a desviaciones persistentes.
El modelo conserva el 50% del tesoro permanente y el 25% de presupuesto.

## Evidencia

La prueba `AjopBaseLiquidityForkTest` utiliza el bloque Base 71,673,943,
el router y la fábrica reales de Uniswap V2 en una bifurcación local.
Sustituye USDC por un token de prueba y crea los contratos localmente.
Simula una compra, un intercambio que altera el precio, una segunda compra
con liquidez pendiente, el intercambio inverso y un reintento. Comprueba
el tesoro y el fondo de presupuesto. Pasó con un RPC público de Base.

Para reproducirla, configurar `BASE_MAINNET_RPC_URL` con un endpoint que
permita consultar ese bloque y ejecutar
`forge test --match-contract AjopBaseLiquidityForkTest -vv`.
Sin esa variable la prueba se omite. No se transmiten transacciones a Base.
La prueba no acredita una compra real ni una auditoría independiente.
