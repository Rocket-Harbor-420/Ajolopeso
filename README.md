# Ajolopeso

**Herramientas abiertas de pagos para comercios, desarrolladas desde México.**

[English version](README.en.md)

Creado por [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso desarrolla herramientas para relacionar un pago digital con un pedido. El software ayuda a revisar la red, el activo, el destinatario, el importe y el estado de confirmación de una transacción.

## Explorar

- [Sitio y demostración en Arbitrum Sepolia](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Servicio de revisión para comercios](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/piloto.html)
- [Hoja de ruta](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ruta.html) y [presentación de financiación](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html)
- [Apoyar el desarrollo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/#apoyo) mediante una aportación voluntaria sin derechos sobre tokens ni inversión
- [Documentación técnica](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [Guía de lanzamiento de AJOP](docs/launch/ajop-lanzamiento-guia.md)
- [Ensayo registrado en Arbitrum Sepolia](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)

## Estado al 20 de diciembre de 2026

El equipo opera Ajolopeso como proyecto activo de producto, comercialización y seguimiento de mercado bajo la dirección de José Roberto de la Vega Arvizu. Consulta el [mandato operativo vigente](docs/operations/operating-role-2026-12-20.md) para las responsabilidades de distribución, capitalización, tesorería y comunicación.

El [servicio comercial Base/USDC](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/healthz) está publicado con recepción de pagos pausada. Su comprobación de disponibilidad devolvió 503. Dos RPC mostraron el recibo exitoso de [creación del coordinador en Base](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf), pendiente de finalidad en la consulta. La emisión y las transacciones de distribución requieren conciliación propia. La capitalización requiere oferta circulante y precio de mercado documentados.

La demostración pública utiliza ETH de prueba sin valor monetario. La transacción enlazada fue un ensayo del operador y no representa una venta.

El repositorio contiene componentes de API, SDK, herramientas para comercios, una cartera experimental y contratos candidatos para Base. Las pruebas locales y de integración verifican comportamientos concretos. La fusión de código no despliega contratos ni habilita cobros.

El router comercial y el coordinador de AJOP tienen procedimientos de despliegue y activación separados. No se ha verificado aquí un cobro comercial real ni una venta de AJOP. Una dirección prevista depende del nonce y todavía no acredita un despliegue. El 1 de enero de 2027 se conserva como fecha objetivo del lanzamiento del token, sujeta a financiación, controles y aceptación operativa.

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
