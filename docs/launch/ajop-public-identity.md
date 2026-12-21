# Identidad pública de Ajolopeso en Base

Ajolopeso es el proyecto de herramientas de pagos y conciliación creado por José Roberto de la Vega Arvizu. AJOP es el símbolo previsto para el token. El contrato que existe en Base es el coordinador de lanzamiento y no el token ERC-20.

| Recurso | Referencia |
| --- | --- |
| Red | Base Mainnet, chain ID 8453 |
| Coordinador | [0x163665C04D4355dB1424D480e19417a0Ac97f2AB](https://basescan.org/address/0x163665C04D4355dB1424D480e19417a0Ac97f2AB#code) |
| Creación | [Transacción de despliegue](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) |
| Código | [AjopProgressiveLaunchCoordinator](../../src/launch/AjopProgressiveLaunchCoordinator.sol) |
| Verificación independiente de compilación | [Coincidencia exacta en Sourcify](https://repo.sourcify.dev/8453/0x163665C04D4355dB1424D480e19417a0Ac97f2AB) |
| Sitio | [Ajolopeso](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) |

La verificación de código de Sourcify confirma la coincidencia con los bytes de creación y ejecución. No acredita una auditoría de seguridad, una emisión, ventas ni una cotización. El nombre del contrato Solidity es AjopProgressiveLaunchCoordinator. La etiqueta pública de BaseScan requiere revisión del explorador.

## Estado de exploradores · 21 de diciembre de 2026

Sourcify confirmó la coincidencia exacta a las 04:48 UTC. Su reenvío a Etherscan devolvió un límite diario de 500 envíos. El envío a Blockscout estaba en cola en la última consulta. BaseScan aún no mostraba código verificado en la consulta posterior. Consultar cada servicio antes de afirmar que publicó la verificación.

Para preparar la entrada Standard JSON con los parámetros originales, ejecutar desde la raíz después de npm ci

    node scripts/prepare-ajop-explorer-verification.mjs <archivo-de-salida.json>

El archivo contiene fuentes públicas del contrato y sus dependencias. El compilador es 0.8.37+commit.f401782d, con optimización de 200 ejecuciones, viaIR y EVM Cancun. El identificador completo es src/launch/AjopProgressiveLaunchCoordinator.sol:AjopProgressiveLaunchCoordinator. El constructor recibe la dirección pública del operador. No utilizar la dirección del coordinador como contrato del token en solicitudes de listado.

## Identidad de los repositorios

- [Repositorio principal](https://github.com/Rocket-Harbor-420/Ajolopeso)
- [Odoo](https://github.com/Rocket-Harbor-420/Ajolopeso-Odoo)
- [Cotización Solana](https://github.com/Rocket-Harbor-420/ajolopeso-solana-quote-lab)
- [Recibos confidenciales](https://github.com/Rocket-Harbor-420/ajolopeso-confidential-receipts)
- [Recibos Stellar](https://github.com/Rocket-Harbor-420/ajolopeso-stellar-receipt-lab)
- [Metadatos históricos AJOL](https://github.com/Rocket-Harbor-420/Ajolopeso-json), separados de AJOP
