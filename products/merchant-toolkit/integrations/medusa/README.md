# Medusa · revisión e integración de pedidos

Adaptador de servidor para asociar un identificador de pedido de Medusa a la creación de una orden Ajolopeso. Utiliza el conector Node existente. Requiere una API y un checkout de producción habilitados por el operador. No instala un proveedor de pagos en Medusa ni captura, reembolsa o entrega pedidos automáticamente.

## Uso

Importar `createMedusaOrderCheckout` desde el backend autorizado. Obtener `storeId` y `orderId` de registros internos, nunca de datos de cliente suministrados sin validar. El objeto `quote` debe proceder del sistema de precios del comercio, con `approved: true`, `asset: "USDC"`, `chainId: 8453` y `amountAtomic` como entero decimal en texto de seis decimales. La conversión desde MXN u otra moneda requiere una cotización independiente aprobada. El adaptador no calcula tipos de cambio.

```js
import { createMedusaOrderCheckout } from "./order-checkout.mjs";

const result = await createMedusaOrderCheckout({
  storeId: "store_example",
  orderId: "order_example",
  quote: { approved: true, asset: "USDC", chainId: 8453, amountAtomic: "12500000" },
  apiOrigin: process.env.AJOLPESO_API_ORIGIN,
  checkoutOrigin: process.env.AJOLPESO_CHECKOUT_ORIGIN,
  merchantApiKey: process.env.AJOLPESO_MERCHANT_API_KEY,
});
// Persist result.orderId against the Medusa order in the merchant database.
// Redirect only when result.status === "pending" and result.checkoutUrl exists.
```

La clave de idempotencia es estable por tienda y pedido. Conservar la relación de órdenes en la base del comercio y rechazar cambios de importe en reintentos. Guardar credenciales en el servidor y evitar registrar la URL del comprador, que incluye un token de acceso.

## Criterios del piloto

1. Una orden válida crea una referencia Ajolopeso y conserva la relación entre identificadores.
2. Un reintento de la misma orden reutiliza la clave y no crea una segunda obligación.
3. Una cotización no aprobada o con red incorrecta se rechaza antes de llamar a la API.
4. Una orden pendiente, expirada o con recibo discordante no se marca como pagada en Medusa.
5. Una confirmación válida se concilia una sola vez mediante el verificador de webhooks y la bandeja de salida del comercio.

El punto 5 requiere conectar el receptor de webhooks y el flujo de autorización/captura de la versión concreta de Medusa. La documentación oficial describe [sesiones de pago](https://docs.medusajs.com/resources/commerce-modules/payment/payment-session) y [eventos de webhook](https://docs.medusajs.com/resources/commerce-modules/payment/webhook-events). Las pruebas locales del adaptador no acreditan una instalación en una tienda Medusa ni una transacción real.
