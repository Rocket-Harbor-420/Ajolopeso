# Preflight de comisiones del piloto Base

17 de diciembre de 2026
Responsable José Roberto de la Vega Arvizu

El preflight de solo lectura estima el coste de la transferencia USDC en Base con dos proveedores. Además de simular el movimiento, consulta el nonce y el oráculo de gas de Base para la parte de datos L1 y la comisión del operador. Usa una transacción tipo 2 sin firmar, con margen de 20% sobre el gas estimado y un límite de precio basado en la tarifa observada. Si falta el oráculo, los proveedores discrepan en nonce o estado, la simulación falla o el saldo no cubre la estimación, no habilita la revisión en cartera.

La cifra es una estimación del estado observado. No acredita el coste final ni una autorización de gasto. La cartera debe revisar nonce pendiente, red, destinatario, importe, comisión y límites antes de firmar. No envía transacciones. El piloto requiere una cartera pagadora distinta y fondos autorizados para USDC y gas.

Referencias técnicas
- [GasPriceOracle del OP Stack](https://specs.optimism.io/experimental/contracts/L2/gas-price-oracle.html)
- [Predeploys del OP Stack](https://specs.optimism.io/protocol/predeploys.html)