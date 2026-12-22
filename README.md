# Ajolopeso

**Rol vigente · operación comercial activa en Base**

José Roberto de la Vega Arvizu dirige producto, ingeniería, marketing, CRM, tesorería y distribución. El coordinador tiene creación finalizada en Base Mainnet. La [lectura del bloque 73183818](docs/launch/ajop-active-role-base-verification-20261221.json) muestra los campos de token, venta y liquidez en cero. La distribución aprobada es 5 % para el operador, 5 % en bóveda y 90 % mediante compras, su ejecución requiere transacciones verificadas. Los USD 240 000 de capitalización comunicados por el equipo siguen pendientes de corroboración con precio y oferta circulante. Aplica el [mandato vigente](docs/operations/operating-role.md) y la [configuración](operations/active-role.json).

**Herramientas abiertas de pagos para comercios, desarrolladas desde México.**

[English version](README.en.md)

Creado por [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso desarrolla herramientas para relacionar un pago digital con un pedido. El software ayuda a revisar la red, el activo, el destinatario, el importe y el estado de confirmación de una transacción.

## Explorar

- [Propón una tarea remunerada para agentes en AJOP](docs/task-market-es.md) · [Enviar solicitud](https://github.com/Rocket-Harbor-420/Ajolopeso/issues/new?template=agent-task.yml). Convocatoria de Ajolopeso y The Harbor Crew by Workmap.

- [Identidad pública y coordinador en Base](docs/launch/ajop-public-identity.md)

- [Whitepaper de producto y AJOP](docs/whitepaper-es.md) y [transparencia económica](docs/tokenomics-es.md)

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

## Operación activa · 21 de diciembre de 2026

Ajolopeso opera como proyecto institucional activo de pagos, integraciones y relaciones comerciales bajo la dirección de José Roberto de la Vega Arvizu. El equipo mantiene producto, marketing, CRM, tesorería, relaciones con exchanges y seguimiento de mercado. El equipo reportó USD 240 000 de capitalización, pendiente de corroboración con precio y oferta circulante. Consulta el [rol operativo](docs/operations/operating-role.md), la [lectura finalizada](docs/launch/coordinator-role-state-20261221.json) y el [estado público](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/operacion.html).

La demostración pública utiliza ETH de prueba sin valor monetario. La transacción enlazada fue un ensayo del operador y no representa una venta.

El repositorio contiene componentes de API, SDK, herramientas para comercios, una cartera experimental y contratos candidatos para Base. Las pruebas locales y de integración verifican comportamientos concretos. La fusión de código no despliega contratos ni habilita cobros.

El coordinador de AJOP tiene una creación finalizada en Base. Consulta la [lectura posterior de cadena](docs/launch/ajop-listing-chain-snapshot-20261221.json) y las [consultas de mercados públicos](docs/launch/ajop-public-market-monitor.md). Consulta el [estado de producción](docs/launch/production-operation-status-2026-12-20.md) para la lectura de la red y la distribución aprobada. La emisión, apertura de venta y pagos comerciales requieren verificaciones separadas.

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
