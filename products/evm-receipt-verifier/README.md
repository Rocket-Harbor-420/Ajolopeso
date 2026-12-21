# Ajolopeso — verificador de recibos EVM

Herramienta de solo lectura de José Roberto de la Vega Arvizu. Consulta un recibo mediante un RPC elegido por el usuario. No firma, transmite ni custodia fondos.

Requiere Node.js 18 o posterior. Descarga los dos archivos `.mjs` de esta carpeta en el mismo directorio. Ejecuta `node --test verify-evm-payment.test.mjs` para las pruebas locales. Consulta `node verify-evm-payment.mjs --help` para las opciones.

Ejemplo de estructura, sustituye los marcadores por los datos reales del pedido.

```text
node verify-evm-payment.mjs --rpc https://TU-RPC --tx 0xHASH --chain-id 42161 --recipient 0xDESTINO --amount 0.01 --confirmations 5
```

Para ERC-20 añade `--asset token --token 0xCONTRATO --decimals 6` con el contrato y los decimales confirmados de forma independiente. El verificador consulta `decimals()` en el bloque del recibo y rechaza valores distintos o respuestas no válidas. El RPC debe permitir consultas históricas. Los números del ejemplo no son una recomendación de finalidad.

`verified` indica coincidencia técnica según el nodo. El programa no detecta hashes reutilizados entre pedidos ni acredita identidad, valor fiduciario o legitimidad del token. Revisa duplicados y excepciones en tu registro. El RPC puede registrar consultas. Para operaciones de mayor valor contrasta con otro nodo y aplica tu política de confirmaciones.

Para preparar una importación de revisión en Odoo, consulta [la guía bilingüe y el exportador](ODOO-STAGING.md). El exportador compara hashes con un registro proporcionado y genera CSV después de verificar los recibos.
