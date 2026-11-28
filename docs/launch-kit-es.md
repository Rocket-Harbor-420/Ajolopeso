# Ajolopeso — kit de lanzamiento público (borrador)

Corte: 25 de octubre de 2026, Ciudad de México  
Estado: producto público en prelanzamiento; los contratos económicos son prototipos locales, AJOP no está desplegado y no hay ventas abiertas.

## Significado del producto

Ajolopeso es un kit abierto para que una web pueda preparar y verificar pagos EVM sin custodiar frases semilla. La cartera firma, el comercio fija el pedido y un verificador confirma la transferencia en la cadena.

El valor que se puede demostrar hoy es el software y su utilidad de prueba. El prototipo propone AJOP con objetivo futuro de MXN $1 y reserva prevista en USDT0 para Arbitrum; no hay reserva financiada ni redención disponible. La demo usa mUSDT0 sin valor en Arbitrum Sepolia. El diseño no garantiza cotización ni paridad. Una firma, intención offline o hash enviado no equivale a un pago liquidado. Consultar [`tokenomics-es.md`](tokenomics-es.md).

## Qué está disponible

- Sitio: https://ajolopeso.tiweedmaster.chatgpt.site/
- Documentación: https://ajolopeso.tiweedmaster.chatgpt.site/docs/
- SDK: https://ajolopeso.tiweedmaster.chatgpt.site/sdk/
- Cartera experimental: https://ajolopeso-wallet-pwa.tiweedmaster.chatgpt.site/
- Código local: ajolopeso-core/
- Red de prueba: Arbitrum Sepolia (chain ID 421614)
- Licencia del SDK: MIT

## Mensaje público en español

> Ajolopeso es un kit abierto de pagos para la web y un prototipo económico en revisión. AJOP apunta a una paridad futura con MXN $1, pero no está desplegado, no tiene reserva financiada ni redenciones disponibles. No hay venta abierta ni rendimiento prometido. Buscamos comercios y desarrolladores para probar el flujo de pagos sin fondos reales.

## Mensaje público en inglés

> Ajolopeso is an open web payment kit and an economic design prototype under review. AJOP has a long-term MXN $1 target, but it is not deployed, has no funded reserve, and cannot currently be redeemed. There is no open sale or promised return. We are looking for merchants and developers to test payment flows without real funds.

## Llamadas a la acción permitidas

1. Abrir la cartera de prueba en Arbitrum Sepolia.
2. Leer la documentación y revisar el código.
3. Proponer un piloto de integración sin fondos reales.
4. Reportar fallos mediante el repositorio público.
5. Apoyar voluntariamente el mantenimiento mediante la dirección Bitcoin pública del sitio. El apoyo no compra AJOP ni otorga derechos.

## Financiación transparente

La primera vía de financiación debe ser un piloto o servicio de integración pagado, con alcance, precio, entrega y recibo definidos. Las donaciones voluntarias y las subvenciones se deben anunciar con su importe y estado real.

No presentar el diseño como oferta vigente ni decir que AJOP ya es una stablecoin. El modelo del paquete de MXN $2 destina MXN $1.20 equivalentes a la reserva; del componente AXO por MXN $0.80, $0.25 se destinan al operador y $0.55 se dividen entre liquidez ($0.275) y desarrollo ($0.275), con redondeo de unidades mínimas de USDT0. Ninguno de los fondos LP/desarrollo es reserva. No anunciar cotización, redención disponible, respaldo efectivo ni fecha de mainnet sin fondos, reglas públicas, revisión independiente y visto bueno jurídico/fiscal.

## Criterio de ingreso

Registrar ingresos solo después de:

- transferencia incluida en cadena con hash y confirmaciones; o
- pago de una plataforma marcado como paid/settled y retirable.

Las visitas, estrellas, seguidores, candidaturas, premios anunciados, saldos de testnet, intenciones offline y transacciones pendientes no son ingresos.

## Próximas puertas técnicas

- Elegir y proteger tesorerías separadas de prueba.
- Ejecutar las pruebas Foundry cuando haya Forge disponible.
- Desplegar solo en Arbitrum Sepolia, verificar bytecode y configurar la PWA.
- Probar DEX solo con faucet tokens y bloquear swaps si el impacto estimado para MXN $100 equivalentes es mayor a 1%.
- Ejecutar un recorrido completo cartera → pedido → transferencia → confirmaciones → recibo.
- Publicar dirección de contrato y explorador solo después de verificar la red.
- Mantener mainnet, venta y liquidez bloqueadas hasta revisión independiente y decisión explícita.

## Borrador de publicación para redes

ES:
Ajolopeso: un kit abierto para probar pagos EVM verificables en la web. AJOP apunta a MXN $1, pero sigue en diseño: no está desplegado, no tiene reserva financiada y no hay ventas ni redenciones. Demo y docs: https://ajolopeso.tiweedmaster.chatgpt.site/

EN:
Ajolopeso is an open kit for testing verifiable EVM payments. AJOP has a MXN $1 target but remains a design: it is not deployed, has no funded reserve, and no sale or redemption is open. Demo and docs: https://ajolopeso.tiweedmaster.chatgpt.site/

## No hacer

- No usar cuentas humanas ni fingir identidad.
- No enviar mensajes masivos ni crear reseñas falsas.
- No vender AJOP como inversión.
- No usar claves privadas en el sitio o en el SDK.
- No desplegar mainnet con una EOA personal como tesorería comunitaria.
- No contar apoyo solicitado como pago recibido.
