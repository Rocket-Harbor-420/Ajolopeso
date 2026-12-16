# Revisión de recibos EVM de Ajolopeso

Herramienta local de solo lectura para apoyar el diagnóstico comercial de conciliación. Compara una orden con una transferencia nativa directa o con un evento ERC-20. Requiere Node.js 20 o posterior y un RPC de la red acordada.

## Uso

En PowerShell, desde `ajolopeso-core`:

```powershell
$env:AJOLOPESO_READONLY_RPC = 'https://sepolia-rollup.arbitrum.io/rpc'
node tools/evm-receipt-review/review.mjs tools/evm-receipt-review/example-arbitrum-sepolia.json
Remove-Item Env:AJOLOPESO_READONLY_RPC
```

El ejemplo consulta una transacción pública de Arbitrum Sepolia utilizada en la demo. El ETH de prueba carece de valor comercial y no acredita ingresos.

Para un caso nuevo, copie el JSON de ejemplo y sustituya los datos acordados. `amountAtomic` es un entero decimal en unidades mínimas del activo. Para un token, agregue `token` con la dirección exacta del contrato. Puede agregar `payer` si la orden exige un pagador concreto. `minConfirmations` debe definirse según la política acordada con el comercio.

La salida JSON indica fecha de observación, red, hash y resultado. El código de salida es 0 para coincidencia, 2 para un resultado sin coincidencia y 1 para entrada inválida o error de ejecución. El RPC solo recibe consultas de lectura. No se conectan carteras ni se firman transacciones.

## Interpretación y entrega

- **COINCIDE** confirma los campos comparados en el RPC consultado, con la profundidad indicada.
- **DISCREPANCIA** señala una diferencia observada o ejecución fallida.
- **PENDIENTE** indica ausencia de recibo o profundidad insuficiente.
- **INCONCLUSO** requiere revisar datos, cambios de bloque o disponibilidad del RPC.

Antes de entregar el informe, contraste una segunda fuente cuando esté disponible, revise la política de finalidad de la red y compruebe que el hash no se asignó antes a otro pedido en el registro del comercio. La herramienta no consulta sistemas privados, no acredita titularidad de carteras, no detecta reembolsos posteriores y no contabiliza ingresos. Las transferencias nativas internas y los tokens no estándar requieren revisión especializada.

Para preparar un PDF, incorpore las observaciones verificadas a la plantilla descrita en `docs/sales/evm-payment-reconciliation-service-runbook-2026-12-13.md`. Revise el informe antes de entregarlo. Nunca solicite claves, frases de recuperación ni acceso remoto al cliente.

## Pruebas

```powershell
node --test tools/evm-receipt-review/review.test.mjs
```

Responsable José Roberto de la Vega Arvizu. Versión 1.0, 16 de diciembre de 2026. Prototipo de apoyo operativo sin auditoría independiente.
