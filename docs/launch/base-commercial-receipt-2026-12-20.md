# Conciliación de cobros comerciales directos en Base

Responsable José Roberto de la Vega Arvizu. Revisión técnica del 20 de diciembre de 2026.

Esta ruta sirve para revisar un pago comercial acordado en USDC nativo a la dirección del operador `0x556cA364EA9512fca9E501349630EfF15f16B9a9`. El verificador solo consulta dos RPC HTTPS. No crea pedidos, no envía transacciones y no abre la recepción general del servicio.

## Procedimiento

1. Acordar por escrito el servicio, entregables, aceptación, importe y moneda, impuestos aplicables, condiciones de cancelación y fecha de pago. Si la cotización está en MXN, acordar expresamente el tipo de cambio, su vigencia y el importe exacto en USDC antes de solicitar una transferencia. Emitir la documentación fiscal que corresponda por separado.
2. Conservar la aceptación y confirmar con el pagador su dirección y la red. Compartir la dirección receptora verificada con el pagador. El pagador decide y firma desde su propia cartera.
3. Cuando se reciba el hash, obtener el bloque confirmado y ejecutar el verificador con los datos acordados. Usar un archivo privado fuera del repositorio o `--stdin`. El ejemplo siguiente es una plantilla y no representa un pago.

```json
{
  "invoiceId": "REFERENCIA_ACORDADA",
  "chainId": 8453,
  "currency": "USDC",
  "paymentMethod": "direct",
  "expectedPayer": "DIRECCION_EVM_DEL_PAGADOR",
  "amountAtomic": "IMPORTE_USDC_EN_MILLONESIMAS",
  "transactionHash": "HASH_DE_TRANSACCION",
  "confirmedBlock": "NUMERO_DECIMAL_DE_BLOQUE"
}
```

```powershell
node scripts/verify-base-commercial-receipt.mjs C:\ruta-privada\cobro.json
```

4. El resultado exige coincidencia de cadena, contrato USDC, pagador, destinatario, importe, llamada directa, evento, bloque canónico y finalidad en dos proveedores. Una transferencia de un contrato intermediario o una cartera inteligente con otro formato requiere revisión específica.
5. Comprobar la procedencia externa, la aceptación del cliente y que la combinación de red, hash e índice de evento y la referencia de factura no estén registradas previamente. Conciliar en el libro autorizado con comprobante, costes y restricciones. El verificador devuelve `PENDING_ATTRIBUTION` y nunca reconoce ingresos automáticamente.

La recepción comercial requiere un cliente real y su consentimiento. El piloto de 0.01 USDC conserva sus validaciones específicas en `verify-base-pilot-settlement.mjs`.
