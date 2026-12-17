# Cobros comerciales directos en USDC

17 de diciembre de 2026 · José Roberto de la Vega Arvizu

La herramienta prepara instrucciones de pago para un presupuesto ya acordado.
Usa USDC nativo en Base (chain ID 8453) y la dirección pública registrada del
operador. No firma ni envía transacciones, no custodia fondos y no emite CFDI.
La cotización, los impuestos aplicables y la aceptación se acuerdan por separado.

## Preparación

Requiere Node.js 22.13 o posterior con `node:sqlite`. Guarde la base de datos
en una carpeta privada fuera del repositorio y con acceso restringido.
El archivo JSON de entrada debe contener referencias reales a la aceptación y
al acuerdo de tipo de cambio. Use identificadores internos sin datos personales.

```json
{
  "id": "REEMPLAZAR",
  "customerRef": "REEMPLAZAR",
  "acceptanceRef": "REEMPLAZAR",
  "quoteRef": "REEMPLAZAR",
  "subtotalMxn": "REEMPLAZAR",
  "taxMxn": "REEMPLAZAR",
  "usdcAmount": "REEMPLAZAR",
  "quoteValidUntil": "REEMPLAZAR_CON_FECHA_ISO"
}
```

Los importes son cadenas decimales. El subtotal y el impuesto se expresan en
MXN. El importe USDC se introduce según la cotización acordada. La herramienta
no calcula tipos de cambio ni determina impuestos. Los marcadores anteriores
no son una cotización válida.

```powershell
$db = 'C:\\ruta-privada\\ajolopeso\\invoices.sqlite'
node operations/commercial-invoices/commercial-usdc-invoice.mjs $db create 'C:\\ruta-privada\\quote.json'
node operations/commercial-invoices/commercial-usdc-invoice.mjs $db verify ID 0xHASH
node operations/commercial-invoices/commercial-usdc-invoice.mjs $db status ID
node operations/commercial-invoices/commercial-usdc-invoice.mjs $db attest ID 'referencia-evidencia-externa'
node operations/commercial-invoices/commercial-usdc-invoice.mjs $db sync-log
```

Ejecute los comandos desde la raíz del repositorio. El comando `create` devuelve una URI
EIP-681 sin firma. Antes de compartirla, confirme con el cliente la red Base,
el contrato USDC, el destinatario, importe, vigencia y coste de red. La URI
no impone la caducidad en cadena y el soporte depende de la cartera.

## Conciliación

`verify` consulta dos RPC públicos independientes. Exige que ambos coincidan
en el recibo finalizado, el bloque canónico, el evento USDC, el destinatario,
el importe exacto y la ventana de cotización. El registro impide asignar el
mismo evento a dos pedidos. Un pago tardío o parcial requiere revisión manual.

Una transferencia directa no contiene el ID del pedido. Antes de ejecutar
`attest`, el operador debe comprobar que el pago pertenece a la contraparte
y al pedido aceptado, y aportar una referencia verificable a esa evidencia.
La herramienta conserva el estado `receipt_verified_unattributed` hasta esa
atestación. `completed.log`, junto a la base privada, incluye solo registros
atestados. `sync-log` recupera entradas faltantes sin duplicarlas.

Las pruebas se ejecutan con
`node --test operations/commercial-invoices/commercial-usdc-invoice.test.mjs`. Usan recibos
sintéticos y no mueven fondos. Conserve respaldos privados de la base y del
registro conforme al procedimiento del operador.

Referencias técnicas
[contratos USDC de Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses)
y [EIP-681](https://eips.ethereum.org/EIPS/eip-681).
