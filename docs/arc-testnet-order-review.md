# Arc Testnet · revisión de pedidos

17 de diciembre de 2026 · José Roberto de la Vega Arvizu

El módulo `sdk/arc-testnet-order-review.js` compara una orden interna con los eventos USDC de una transacción en Arc Testnet (cadena 5042002). Consulta dos orígenes HTTPS configurados por el servidor y exige que coincidan en bloque finalizado y transferencias. Lee el evento del emisor de sistema de 18 decimales y evita contar también el evento ERC-20 espejo. La orden utiliza unidades USDC de seis decimales.

```js
import { reviewArcTestnetOrder } from '../sdk/arc-testnet-order-review.js';

const result = await reviewArcTestnetOrder({
  orderId: 'order_123',
  transactionHash: process.env.TESTNET_TX_HASH,
  recipient: process.env.TESTNET_RECIPIENT,
  amountAtomic6: '1250000',
}, { rpcUrls: [process.env.ARC_RPC_PRIMARY, process.env.ARC_RPC_SECONDARY] });
console.log(result.state);
```

Utiliza datos de pedidos de confianza y configura proveedores operados independientemente. Dos nombres de dominio distintos no prueban independencia. `match_candidate` incluye una clave de recibo para el registro de deduplicación. La aplicación debe comprobar identidad, vigencia y asociación del pedido, y consumir esa clave de forma atómica en su propia base antes de cualquier acción. El módulo no acredita saldos, no reserva fondos y no valida un pago de producción.

Ejecuta `node --test sdk/arc-usdc-inspector.test.js sdk/arc-testnet-order-review.test.js` desde la raíz. Las pruebas usan respuestas RPC simuladas. La demo pública en [Arc Lab](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/arc-usdc-lab.html) permite consultar fuentes reales en modo de solo lectura.

Para repetir la consulta real de una transacción pública de terceros, ejecuta `node scripts/demo-arc-testnet-order-review.mjs`. El resultado es evidencia de lectura de testnet y no de un pago a Ajolopeso.

Referencias [eventos de Arc](https://docs.arc.io/integrate/infrastructure/indexing-events) y [guía de integración](https://www.arc.io/blog/integrating-arc-for-deposits-and-withdrawals).
