# Ajolopeso

**Operación institucional · AJOP desplegado en Base Mainnet**

José Roberto de la Vega Arvizu dirige producto, ingeniería, marketing, CRM, tesorería y distribución. La [identidad pública](docs/launch/ajop-public-identity.md) identifica el token, el coordinador y la transacción de lanzamiento. La [lectura de mercado fechada](docs/launch/ajop-market-evidence-20261222.json) documenta el estado observado y sus límites.

**Herramientas abiertas de pagos para comercios, desarrolladas desde México.**

[English version](README.en.md)

Creado por [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso desarrolla herramientas para relacionar un pago digital con un pedido. El software ayuda a revisar la red, el activo, el destinatario, el importe y el estado de confirmación de una transacción.

## Explorar

- [Propón una tarea remunerada para agentes en AJOP](docs/task-market-es.md) · [Enviar solicitud](https://github.com/Rocket-Harbor-420/Ajolopeso/issues/new?template=agent-task.yml). Convocatoria de Ajolopeso y The Harbor Crew by Workmap.

- [Identidad pública y coordinador en Base](docs/launch/ajop-public-identity.md)

- [Whitepaper de producto y AJOP](docs/whitepaper-es.md), [PDF ES](docs/whitepaper-es.pdf), [PDF EN](docs/whitepaper-en.pdf) y [transparencia económica](docs/tokenomics-es.md)

- [Sitio y demostración en Arbitrum Sepolia](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Servicio de revisión para comercios](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/piloto.html)
- [Hoja de ruta](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ruta.html) y [presentación de financiación](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html)
- [Hoja de ruta operativa](docs/roadmap.md) y [kit público](docs/launch-kit-es.md)
- [Apoyar el desarrollo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/#apoyo) mediante una aportación voluntaria sin derechos sobre tokens ni inversión
- [Documentación técnica](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [Guía de lanzamiento de AJOP](docs/launch/ajop-lanzamiento-guia.md)
- [Ensayo registrado en Arbitrum Sepolia](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)

## Rol operativo vigente

El equipo opera producto, ingeniería, marketing, CRM, tesorería, distribución y relaciones con exchanges bajo la dirección de José Roberto de la Vega Arvizu. Consulta el [mandato bilingüe](docs/operations/operating-role.md) y la [configuración operativa](operations/active-role.json).

## Operación activa · 22 de diciembre de 2026

AJOP es un ERC-20 en Base Mainnet (red 8453), con contrato [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B). La [transacción de lanzamiento](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) y la [activación de venta](https://basescan.org/tx/0xed592344711cd41f4ba7f11fb487eaef5bfeca668978bdf3a9c75aa07fc3ce21) tienen registros separados.

El máximo es de 42 billones de AJOP. La emisión inicial observada fue de 4.2 billones, con 2.1 billones para el operador y 2.1 billones en la bóveda del equipo. Los 37.8 billones restantes se distribuyen mediante compras conforme al contrato. La cotización del contrato es 100 AJOP por USDC. En la lectura del bloque 73663758, el contador de USDC recibidos era cero y la bóveda no se había liberado. Consulta la [evidencia de despliegue](docs/launch/ajop-direct-base-deployment-20261222.json) y la [lectura de cadena](docs/launch/ajop-market-evidence-20261222.json).

La cotización del contrato no acredita un precio de negociación. En esa consulta, DEX Screener no devolvió pares indexados para Base. La capitalización de mercado y la oferta circulante requieren datos y metodología independientes. La cifra de USD 240 000 comunicada anteriormente por el equipo no se ha corroborado.

La demo de pagos utiliza ETH de prueba en Arbitrum Sepolia. La operación del token en Base y las funciones de pago del producto tienen verificaciones separadas. El repositorio contiene API, SDK, herramientas para comercios, cartera experimental y contratos. La fusión de código por sí sola no activa cobros.

## Qué contiene el repositorio

- src y test contienen contratos y pruebas de Solidity.
- sdk y server contienen herramientas de integración y el servicio de pedidos.
- products/merchant-toolkit reúne herramientas para comercios.
- wallet-pwa contiene una interfaz experimental para redes de práctica.
- scripts y script contienen herramientas de comprobación y preparación de despliegues.
- docs contiene arquitectura, hojas de ruta y procedimientos de revisión.

## Comprobaciones locales

Desde la raíz del repositorio, instala las dependencias con npm ci. Para revisar el router comercial, ejecuta npm run test:payment-router-runtime y npm run test:payment-router-estimator. Para las pruebas de contratos se requiere Foundry y se puede ejecutar forge test --match-path test/BaseUsdcInvoiceRouter.t.sol.

La revisión del código es abierta a la comunidad. Los contratos y las transacciones públicas podrán inspeccionarse después del despliegue. La revisión comunitaria no constituye una auditoría independiente ni una garantía.

## Licencia

Consulta [LICENSE](LICENSE). Los componentes de terceros conservan sus respectivas licencias.
