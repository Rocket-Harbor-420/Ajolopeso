# Identidad pública de Ajolopeso en Base

Ajolopeso es el proyecto de pagos y conciliación creado por José Roberto de la Vega Arvizu. El símbolo del token es AJOP. Las direcciones siguientes corresponden a funciones distintas en Base Mainnet (8453).

| Recurso | Referencia |
| --- | --- |
| Token AJOP | [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B#code) |
| Código del token | [Sourcify, coincidencia exacta](https://repo.sourcify.dev/8453/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B) |
| Coordinador | [0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D](https://basescan.org/address/0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D#code) |
| Código del coordinador | [Sourcify, coincidencia exacta](https://repo.sourcify.dev/8453/0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D) |
| Lanzamiento | [Transacción](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) |
| Venta | [Contrato de venta](https://basescan.org/address/0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6) |
| Sitio | [Ajolopeso](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) |

La [evidencia de despliegue](ajop-direct-base-deployment-20261222.json) distingue el lanzamiento y la activación de venta. El coordinador anterior 0x163665C04D4355dB1424D480e19417a0Ac97f2AB es histórico y no es el token.

## Estado de exploradores · 22 de diciembre de 2026

La [consulta de mercados públicos](ajop-official-market-check-20261222.md) registra las respuestas de los exchanges y sus límites de verificación.

Sourcify confirmó coincidencia exacta de creación y ejecución para el token y el coordinador a las 06:57 UTC. El reenvío a Etherscan devolvió límites de tráfico y el reenvío a Blockscout generó identificadores de verificación. BaseScan aún no mostraba la fuente verificada en la última consulta. Una etiqueta pública requiere la revisión de BaseScan y puede requerir prueba de control. La verificación de código no constituye auditoría, listado comercial ni prueba de ingresos o capitalización.

Para preparar el JSON estándar desde la raíz tras npm ci

    node scripts/prepare-ajop-explorer-verification.mjs token <salida.json>
    node scripts/prepare-ajop-explorer-verification.mjs coordinator <salida.json>

El compilador es 0.8.37+commit.f401782d, optimización de 200 ejecuciones, viaIR y EVM Cancun.

## Repositorios públicos

- [Principal](https://github.com/Rocket-Harbor-420/Ajolopeso)
- [Odoo](https://github.com/Rocket-Harbor-420/Ajolopeso-Odoo)
- [Cotización Solana](https://github.com/Rocket-Harbor-420/ajolopeso-solana-quote-lab)
- [Recibos confidenciales](https://github.com/Rocket-Harbor-420/ajolopeso-confidential-receipts)
- [Recibos Stellar](https://github.com/Rocket-Harbor-420/ajolopeso-stellar-receipt-lab)
- [Metadatos históricos AJOL](https://github.com/Rocket-Harbor-420/Ajolopeso-json), separados de AJOP
