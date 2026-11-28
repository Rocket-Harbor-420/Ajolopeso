# Esquema de almacenamiento para comercios

`schema/merchant-postgres.sql` es el esquema usado por el API self-hosted de `server/`: pedidos, reserva de intenciones offline y asociación única de un hash de transacción. El adaptador PostgreSQL implementa las operaciones atómicas que necesita el verificador. Es código para desplegar y operar por cuenta propia, no un backend hospedado por Ajolopeso ni un servicio multi-comercio operado por el proyecto.

## Reglas de uso

- El comercio crea el pedido y calcula `order_hash` usando una serialización canónica sin datos personales.
- Normaliza direcciones EVM a minúsculas antes de guardar.
- La tabla impone unicidad en `(chain_id, token_address, payer_address, order_nonce)` y permite un reintento idempotente solo si coincide tanto `order_id` como `intent_digest`.
- La asociación de TXID también es única; el mismo pedido no puede cerrarse con dos TXIDs distintos.
- El verificador del comercio consulta el RPC y valida recibo/eventos. Después de alcanzar confirmaciones, una transacción de base de datos vuelve a comprobar el estado del pedido, reserva el TXID y lo marca confirmado.
- Nunca mantengas una transacción de base de datos abierta mientras esperas una llamada externa al RPC. Consulta primero; después reclama el hash y actualiza el estado con una transacción breve que comprueba que el pedido sigue pendiente.
- Los timestamps se guardan como `timestamptz`; los campos que viajan en EIP-712 son Unix seconds y las cantidades EVM son enteros decimales, no valores de coma flotante.

La migración SQL y el adaptador ya están implementados. Aún faltan pruebas de integración contra PostgreSQL real, respaldo/recuperación, control de acceso de producción, retención, cifrado operativo, monitoreo, límites de abuso y revisión de seguridad. No existe un servicio desplegado.
