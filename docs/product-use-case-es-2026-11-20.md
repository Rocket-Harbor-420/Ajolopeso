# Ajolopeso: cobro verificable para comercio de proximidad

**Brief de producto y marketing · 20 de noviembre de 2026 · Hipótesis por validar**

## Qué puede resolver

Un comercio pequeño necesita saber si una orden concreta fue pagada. Una captura de pantalla puede ayudar a conversar, pero no demuestra que el dinero llegó. Ajolopeso propone relacionar la orden con la red, el activo, el destinatario y el importe exactos; el comercio marca el pedido como pagado después de comprobar el recibo en cadena y aplicar sus confirmaciones.

El primer producto es una experiencia de **cobro y conciliación EVM**. AJOP no es necesario para esa tarea: el SDK de pagos y el verificador de recibos pueden trabajar con un ERC-20 de la red acordada. El modelo MXN, la reserva, AJOP, AXO y cualquier redención son líneas separadas, aún sin contratos desplegados ni fondos.

## Lo que existe y su límite actual

- El SDK 0.5.0 ofrece un botón web que solicita una transferencia ERC-20 en Arbitrum Sepolia y comunica el hash enviado. Ese evento de navegador no confirma el pago.
- El verificador del servidor coteja red, recibo exitoso, contrato, calldata, evento `Transfer`, cantidad, destinatario, pagador opcional, confirmaciones y uso único del hash.
- El transporte QR/NFC y la cola local trasladan intenciones firmadas. La intención queda pendiente; no bloquea fondos, no prueba saldo ni permite entregar el pedido.
- El API de comercios y PostgreSQL están implementados localmente, no alojados ni conectados a una instancia productiva.
- El monedero PWA es experimental y permite transferencias de testnet. No hay token Ajolopeso desplegado.
- Arbitrum Sepolia está activa (chain ID `421614`). En la consulta posterior del bloque `331004005`, la dirección designada tenía `0.012 ETH` de faucet, nonce 0 y ningún bytecode. El gas no tiene valor económico; no consta un despliegue Ajolopeso.

Por ello, **hoy no existe un checkout Ajolopeso listo para cobrar una compra real**. La aplicación inmediata es una propuesta de flujo y producto en testnet; cualquier uso comercial debe esperar a una integración y operación apropiadas.

## Escenario de uso inicial

1. El comercio crea una orden con monto, artículo/servicio, plazo y destinatario.
2. Comparte un QR o enlace de pago que muestra claramente red, activo, cantidad y comercio.
3. La persona cliente revisa esos datos y autoriza una transferencia desde su propia cartera.
4. Ajolopeso muestra “enviado / pendiente” y proporciona el hash de transacción.
5. El servidor del comercio verifica la orden contra la cadena. Solo después del recibo exitoso y las confirmaciones acordadas aparece “confirmado”.
6. El comercio entrega la compra y conserva el comprobante vinculado al pedido.

En una desconexión, un paquete firmado puede servir para conservar una solicitud pendiente y retomarla después. El comercio no debe tratarlo como dinero recibido ni entregar un producto basándose solo en la firma, el QR, el hash enviado por el navegador o una captura.

## Perspectiva antropológica de marketing

Este marco es una hipótesis de diseño, no un resultado de entrevistas. Parte de prácticas reconocibles de intercambio: alguien ofrece un bien o servicio, ambas partes acuerdan un precio y necesitan una señal compartida para saber cuándo cumplir. La oportunidad de Ajolopeso es hacer visible esa señal y reducir discusiones de conciliación, sin pedir al comercio que abandone su relación habitual con el cliente.

- **Confianza visible:** la persona comerciante ve el mismo monto, destinatario, estado y recibo que la persona cliente.
- **La relación va primero:** el mensaje habla de pedidos y comprobantes; no de especulación, inversión o promesas de paridad.
- **Respeto por la práctica existente:** el pago EVM se ofrece como otra opción, no como reemplazo obligatorio del efectivo, transferencia bancaria o trato presencial.
- **Lenguaje sin jerga:** mostrar “enviado”, “pendiente” y “confirmado” con su significado; no convertir una firma en “pago realizado”.
- **Acceso y dignidad:** pocos pasos, texto claro, soporte móvil, montos comprensibles y costos de red visibles antes de autorizar. No usar la etiqueta “no bancarizado” para describir a la clientela sin evidencia.
- **Desconexión honesta:** el modo offline mantiene una solicitud pendiente y explica qué falta para confirmar; no promete disponibilidad, crédito ni protección contra doble gasto.

### Hipótesis a contrastar con comercios

1. Verificar recibos puede ahorrar tiempo frente a revisar manualmente capturas y exploradores.
2. Un QR que expresa orden, monto y destinatario resulta más comprensible que copiar una dirección.
3. La fricción de instalar/conectar una cartera y obtener el activo puede ser mayor que el beneficio para compras cotidianas.
4. El modo de “pendiente hasta reconectar” puede ayudar a registrar pedidos, pero no reemplaza una confirmación de pago.

No hay entrevistas, comercios piloto ni métricas de uso confirmadas todavía. Registrar el lenguaje que usan las personas y sus objeciones antes de adoptar estas hipótesis como mensajes de marca.

## Mensaje comercial listo para adaptar

> **Cada pedido, con un comprobante claro.**
>
> Ajolopeso desarrolla herramientas para preparar cobros EVM y verificar que una transferencia coincida con el pedido: red, activo, destinatario y monto. El prototipo se encuentra en Arbitrum Sepolia; sus tokens no tienen valor. No hay pagos reales, emisión ni redención de AJOP. Primero queremos comprobar que el flujo ayuda a un comercio a conciliar pedidos y a explicar cuándo un pago está pendiente o confirmado.

## Medición del valor

En un piloto posterior, medir por separado: tiempo de conciliación por pedido, proporción de hashes que coinciden con la orden, tiempo de confirmación, intentos fallidos, disputas, abandono al conectar una cartera, comprensión de cargos/red y repetición voluntaria del flujo. No usar seguidores, instalaciones, capitalización de mercado o firmas como sustituto de ventas o pagos recibidos.

## Límites de producto

La disponibilidad de un SDK no demuestra que un comercio lo use. Un recibo en Arbitrum Sepolia no representa un pago comercial. AJOP no es hoy una stablecoin disponible: no hay contrato desplegado, reserva financiada, venta abierta, redención operativa ni precio garantizado. Un futuro piloto con activos de valor requiere presupuesto y controles independientes de la prueba de testnet, así como revisión legal/fiscal, seguridad, custodia, operación de reservas y autorización aplicable.


## Actualización operativa — demo pública v5, 20 de noviembre de 2026

La versión 5 está publicada en https://ajolopeso-pagos-testnet.sunsetgull22.chatgpt.site/. Incluye la experiencia demostrativa de pedido/comprobante y ofertas de diagnóstico y piloto de integración con precios propuestos y CTA de cotización. El ejemplo y las ofertas no son cliente, pedido vendido ni señal de demanda; no hay checkout conectado.

La versión muestra una ruta de pago con ETH de Arbitrum Sepolia (421614) y permite consultar el recibo después de una transferencia. Desde Chrome se observó que la cartera aún no tenía agregada esa red; v5 puede solicitar agregarla al pulsar “Conectar cartera”. La acción de agregar red no inicia una transferencia. Al corte no se confirmó una cuenta conectada ni un pago de usuario desde el navegador. La preparación del contrato de demo se simuló en Foundry, pero el Nano X no se conectó y no hubo firma ni broadcast. La lectura RPC posterior mostró nonce pendiente 0 y ningún bytecode en la dirección bootstrap prevista. Los 0.012 ETH observados son de faucet de testnet; no son ingreso, capital ni prueba de venta. No hay contratos Ajolopeso desplegados ni reserva financiada.

El objetivo inmediato de marketing es aprender cómo ambas partes identifican que un pago corresponde al mismo trato. La página comunica la hipótesis y evita presentar la experiencia como adopción validada. La validación futura propuesta es conversar con comerciantes y clientes, probar cómo entienden los estados, medir fricción y recoger objeciones antes de cerrar lenguaje de marca.
