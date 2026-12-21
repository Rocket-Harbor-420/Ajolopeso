# Ajolopeso · preparación de recibos EVM para Odoo

21 de diciembre de 2026 · José Roberto de la Vega Arvizu

El exportador consulta recibos mediante el verificador de solo lectura y genera un CSV para revisión e importación a un modelo de preparación de Odoo. No se conecta a Odoo, no contabiliza pagos ni confirma entregas. Requiere Node.js 18 o posterior.

## Uso

1. Copia [orders.example.json](orders.example.json) y reemplaza los datos de ejemplo por los de los pedidos. Cada hash se asigna a un solo pedido. Para activos ERC-20 indica contrato y decimales confirmados.
2. Prepara un registro JSON de recibos ya utilizados con objetos `{"chainId":8453,"transactionHash":"0x..."}`. [registry.example.json](registry.example.json) contiene `[]` y solo corresponde a un registro vacío.
3. Configura `AJO_RPC_URL` con un RPC de lectura de la red. Protege cualquier credencial del proveedor.
4. Ejecuta el exportador y revisa su código de salida antes de importar.

```powershell
$env:AJO_RPC_URL = "https://TU-RPC"
node odoo-receipt-staging.mjs orders.json registry.json > receipts-review.csv
if ($LASTEXITCODE -ne 0) { throw "La exportación falló. No importes el archivo." }
```

La exportación completa se rechaza si hay recibos pendientes, discrepancias o duplicados dentro del lote o del registro suministrado. El identificador externo es estable por red y hash. El verificador agrega las transferencias ERC-20 coincidentes de una transacción, por lo que se reserva el hash completo para un pedido.

## Importación y control

El módulo [Ajolopeso EVM Receipt Review](../odoo-addons/ajolopeso_receipt_staging/README.md) para Odoo 18 proporciona el modelo de preparación y los campos correspondientes. Instálalo primero en una base de ensayo. Importa el CSV en EVM receipt review y comprueba el mapeo de columnas, incluido ID externo. El ID externo permite identificar la misma fila en reimportaciones al mismo modelo.

El registro suministrado debe mantenerse actualizado y compartirse entre procesos. La exportación no reserva el recibo de forma atómica ni actualiza el registro. Confirma la importación y registra el uso antes de procesar otro lote. Para trabajo concurrente se necesita una restricción única transaccional en el sistema receptor.

El importe es del activo, sin conversión automática a MXN ni registro contable. Revisa identidad, tipo de cambio, finalidad, reorgs y política de confirmaciones antes de contabilizar o entregar. Un RPC puede informar datos incorrectos. Contrasta operaciones importantes con un segundo proveedor.

## English

The exporter verifies each receipt through a read-only RPC and writes a review CSV for the [Ajolopeso Odoo 18 review module](../odoo-addons/ajolopeso_receipt_staging/README.md). It does not connect to Odoo, post accounting entries, or fulfill orders. Install and test the module in a non-production database first, then map the CSV columns to the review fields and External ID.

Supply the orders and a JSON registry of previously used chain ID and transaction hash pairs. The whole batch is rejected on pending, mismatched or duplicate receipts. The external ID is stable per chain and hash. A transaction is reserved for one order because the verifier aggregates matching ERC-20 transfers.

Keep the registry current. The export neither reserves receipts atomically nor updates the registry. Concurrent processing needs a unique transactional constraint in the receiving system. Amounts are asset units without fiat conversion. Review finality, exchange rates and accounting treatment before posting.
