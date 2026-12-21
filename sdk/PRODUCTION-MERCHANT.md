# Cliente de comercio Base USDC

El módulo merchant-production se ejecuta en el servidor del comercio. Mantenga la clave API en un almacén de secretos y nunca la envíe al navegador. Configure el origen HTTPS exacto del servicio autorizado.

~~~js
import { createProductionMerchantClient } from "@ajolopeso/pay-widget-prototype/merchant-production";

const client = createProductionMerchantClient({
  apiOrigin: process.env.AJOLPESO_API_ORIGIN,
  apiKey: process.env.AJOLPESO_MERCHANT_API_KEY,
});

// Persistir esta clave por pedido para reintentar la misma solicitud.
const order = await client.createOrder({
  amountAtomic: "10000", // 0.01 USDC, seis decimales
  description: "Pedido de prueba", // visible para el comprador, máximo 160 caracteres
  idempotencyKey: "order-unique-123456",
});
// Compartir order.id y order.customerToken solo con el comprador previsto.
// No registrar el token ni incluirlo en analítica.
~~~

El nombre del comercio proviene de su cuenta registrada. La descripción es opcional, se fija al crear la orden y se muestra como texto en el checkout. No incluyas datos sensibles. Una misma clave de idempotencia debe conservar la misma descripción.

El servicio debe tener recepción habilitada para crear órdenes. El token de comprador es una credencial limitada a la orden. El checkout se abre en /pay/{id} con el token en el fragmento t. La firma de asociación y el envío se hacen en la cartera del comprador.

La respuesta incluye paymentState para distinguir pending, in_review, confirmed, expired, cancelled, refund_requested y refunded. El hash de devolución se expone tras verificar la transferencia separada. El estado original de la orden se conserva en status.

listOrders permite paginar hasta 100 registros por solicitud. requestFullRefund registra una solicitud de devolución completa. verifyRefund solo verifica una transferencia que el comercio haya autorizado y enviado por separado. El cliente nunca firma ni transfiere fondos.

El CLI de consulta utiliza AJOLPESO_API_ORIGIN y AJOLPESO_MERCHANT_API_KEY en el entorno del proceso.

~~~powershell
node products/merchant-toolkit/cli/production.mjs list
node products/merchant-toolkit/cli/production.mjs status ORDER_UUID
node products/merchant-toolkit/cli/production.mjs refunds
~~~

La clave y las respuestas privadas deben mantenerse fuera de registros compartidos. Consulte docs/launch/base-usdc-production-v6-2026-12-17.md para los controles de activación y recuperación.

The client also exposes accountingReport, appendAccountingEntry, listStaff,
createStaff, rotateStaff and revokeStaff. Staff administration requires the
owner key. Each newly issued staff key is returned once and must be stored
securely. The SDK never sends funds. Accounting classifications are merchant
attestations and require independent evidence. Use stable idempotency keys for
accounting entries. The read-only CLI accepts the accounting command.

## Filtros y exportación

listOrders y exportOrders aceptan paymentState, status, query, from y to. El estado de pago distingue revisión y devoluciones. status conserva el estado original de la orden. Si se envían ambos filtros se aplican conjuntamente. Las fechas del SDK deben usar ISO UTC con milisegundos. El límite superior de fecha es exclusivo.

~~~js
const page = await client.listOrders({ paymentState: "in_review", limit: 50 });
const refunds = await client.exportOrders({ paymentState: "refunded", limit: 1000 });
~~~

La consola de comercio ofrece los mismos estados. Las exportaciones JSON incluyen paymentState y refundTransactionHash. CSV añade payment_state y refund_transaction_hash al final de las columnas existentes. Solo se informa el hash de una devolución verificada.

~~~powershell
node products/merchant-toolkit/cli/production.mjs list --payment-state in_review --limit 50
node products/merchant-toolkit/cli/production.mjs export --payment-state refunded
~~~
