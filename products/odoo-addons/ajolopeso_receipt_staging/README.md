# Ajolopeso · revisión de recibos EVM para Odoo 18

21 de diciembre de 2026 · José Roberto de la Vega Arvizu

Módulo de preparación para importar el CSV generado por [el exportador](../../evm-receipt-verifier/ODOO-STAGING.md). Conserva los importes como texto decimal exacto. El modelo `ajolopeso.evm.receipt` presenta filas pendientes de revisión y aplica una restricción única por red y hash. Normaliza direcciones y hashes a minúsculas. La identidad de una fila no se puede modificar después de crearla.

## Instalación y uso

1. Copia la carpeta `ajolopeso_receipt_staging` a una ruta de complementos de Odoo 18 incluida en `addons_path`.
2. En una base de ensayo, actualiza la lista de aplicaciones e instala **Ajolopeso EVM Receipt Review**. El acceso al modelo y al menú se limita al grupo de administración de ajustes.
3. Genera el CSV con el exportador de recibos y revisa el código de salida. En **Ajolopeso → EVM receipt review**, abre el menú de acciones y selecciona la importación de registros de Odoo. Selecciona el archivo UTF-8. Si el asistente no detecta los campos, mapea las columnas según la tabla.
4. Ejecuta primero la prueba de importación. Importa y revisa la fila. Una reimportación con el mismo ID externo actualiza esa fila. Un ID externo diferente para la misma red y hash se rechaza por la restricción única.
5. Verifica la finalidad de la transacción, el pedido y los criterios contables antes de registrar un asiento o entregar un pedido por separado. El módulo no consulta la cadena, no contabiliza y no autoriza entregas.

| Columna CSV | Campo técnico |
|---|---|
| External ID | `id` |
| Order reference | `order_reference` |
| Chain ID | `chain_id` |
| Transaction hash | `transaction_hash` |
| Asset type | `asset_type` |
| Token contract | `token_contract` |
| Recipient | `recipient` |
| Amount in asset units | `amount_asset_units` |
| Receipt block | `receipt_block` |
| Confirmations | `confirmations` |

Los administradores pueden importar y modificar datos de revisión. Mantén un registro de evidencias y controla quién tiene ese permiso. La restricción única protege la base receptora frente a importaciones concurrentes. Una restauración o eliminación administrativa requiere revisar de nuevo el registro de recibos utilizados.

## Pruebas

Con Odoo 18 y PostgreSQL en una base desechable, instala `base_import` y `ajolopeso_receipt_staging` con `--test-enable --test-tags /ajolopeso_receipt_staging --stop-after-init`. Las pruebas ejercitan el importador CSV, la reimportación, la prueba sin escritura y las validaciones. Utilizan datos sintéticos y no transfieren fondos.

## English

This Odoo 18 add-on stages receipt CSV files for administrative review. Add its parent directory to `addons_path`, install the app in a test database, and import the exporter’s UTF-8 CSV from **Ajolopeso → EVM receipt review**. Map the columns as shown above and run the import test first. External IDs support repeat imports. The database enforces uniqueness on chain ID and transaction hash. Only settings administrators have access. The add-on does not query a chain, post accounting entries or fulfill orders. Verify finality and accounting treatment separately. Test with `base_import` and the add-on installed using the command flags above.
