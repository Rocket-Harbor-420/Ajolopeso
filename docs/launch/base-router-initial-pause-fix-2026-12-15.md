# Base/USDC router — cierre seguro al desplegar

15 de diciembre de 2026. La versión anterior empezaba con `paused=false`. Eso dejaba el router habilitado inmediatamente después del despliegue, antes de que el operador verificara sus controles, aunque todavía se requiriera una factura registrada. El nuevo código inicializa `paused=true`. Solo la dirección inmutable `invoiceManager` puede reanudarlo después de comprobar el despliegue y la operación.

## Cambio y pruebas

La prueba de Foundry nueva despliega una instancia fresca, verifica que comienza pausada, registra una factura, demuestra que el pago falla y que una persona no administradora no puede reanudarlo. Después habilita el contrato con el manager y comprueba el pago en el token simulado. Las pruebas regulares de estados continúan iniciando el fixture en modo activo por una llamada explícita del manager.

`forge test -vv`: 58 pruebas pasan en 6 suites. El router tiene 10 pruebas. `npm run compile:payment-router` compila con solc 0.8.37. Son pruebas locales con token simulado; no son auditoría ni transacción real.

## Lectura de Base Mainnet

El 15 de diciembre, dos RPC de orígenes distintos confirmaron chain ID 8453, bytecode del USDC nativo configurado y seis decimales. La consulta de saldo se limita a la dirección EVM del operador documentada en el proyecto y a Base Mainnet; no afirma el saldo del Ledger en otras redes o activos.

Dos estimaciones de solo lectura, usando el operador de manera provisional como deployer, tesorería y manager, midieron 676,122 unidades de gas. Con un margen de 20% para gas y precio, dieron un máximo aproximado de 0.000010753 ETH, alrededor de 0.0000107533 ETH entre los dos RPC. El saldo consultado en Base supera esa cota. La cotización es dinámica y caduca en cinco minutos. El mismo operador en los tres roles es una hipótesis para calcular gas, no una recomendación de control ni aprobación de parámetros. No se ha firmado ni transmitido transacción alguna.

Fuentes técnicas consultadas: [documentación de Base para chain ID](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_chainId), [Circle sobre USDC nativo en Base](https://www.circle.com/blog/usdc-now-available-natively-on-base).

## Estado de lanzamiento

El router sigue sin desplegar y sin revisión independiente. El `invoiceManager` y la tesorería son inmutables, se deben elegir y verificar con control recuperable antes de desplegar. El contrato solo es una ruta; aún se requiere integrar y probar API, panel, checkout, RPC, almacenamiento, backups, alertas, términos y conciliación en producción. Los pagos permanecen fuera de servicio hasta que se complete la lista de aceptación y una prueba real autorizada. La venta de AJOP no forma parte de este contrato.
