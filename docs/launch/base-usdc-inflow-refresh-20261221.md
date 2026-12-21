# Entradas USDC en Base · revisión del 21 de diciembre de 2026

Dos proveedores RPC consultaron eventos de USDC nativo dirigidos a la tesorería operativa en los bloques finalizados 73143548–73153547. Coincidieron en el hash del bloque final y en los registros. Ambos devolvieron cero transferencias y ninguna ventana falló. El [resultado completo](base-usdc-inflow-refresh-20261221.json) identifica el intervalo, los proveedores y la hora de observación.

El intervalo continúa la revisión de [bloques anteriores](base-usdc-inflow-dual-rpc-20261221.json). La lectura cubre solo ese activo, red, dirección e intervalo. No acredita ingresos ni excluye transferencias en otras redes o activos. Cualquier evento posterior requiere cotejar orden, contraparte, costes y restricciones antes de contabilizarlo.

El [procedimiento de lectura](base-usdc-readonly-checkpoints.md) describe la continuación con dos RPC HTTPS. El [escáner](../../scripts/scan-base-usdc-incoming.mjs) no firma ni transmite transacciones. Las consultas a proveedores públicos pueden sufrir límites de uso.
