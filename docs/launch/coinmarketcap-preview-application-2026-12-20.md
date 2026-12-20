# Ajolopeso · expediente para solicitud preliminar de CoinMarketCap

Estado del 20 de diciembre de 2026. Borrador para el formulario oficial, sin enviar. CMC conserva la decisión sobre la ficha. El objetivo es solicitar una ficha Preview/Untracked, sujeta a su evaluación.

## Campos de la solicitud

| Campo | Valor propuesto |
|---|---|
| Tipo | New Listing · Add cryptoasset |
| Correo de contacto publicado | `harboristhelaw@outlook.com` |
| Asunto | Ajolopeso - AJOP - Add cryptoasset |
| Relación | Authorized project operations representative acting on the instructions of founder José Roberto de la Vega Arvizu. |
| Fecha de lanzamiento del proyecto | Pendiente confirmar. El 1 de octubre de 2026 es la fecha del primer paquete de landing conservado. CMC admite hitos como la redacción del plan de negocio. Si se utiliza esta fecha, explicar exactamente qué acredita y enlazar la cronología. No corresponde al lanzamiento del token. |
| Proyecto / símbolo | Ajolopeso / AJOP |
| Categoría | Payments, si figura en la selección oficial |
| Descripción breve | Digital payment order verification and reconciliation tools for merchants and developers. |
| Sitio | https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ |
| Logo | https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/brand/ajolopeso-cmc-200.png |
| Plataforma / contrato | Base propuesta para el candidato. No hay contrato desplegado. Seleccionar no aplicable e introducir `NA` para la solicitud preliminar conforme a la indicación del formulario. Confirmar la selección que permita la interfaz. |
| Mercados / explorador | `NA`, sin mercado AJOP de producción acreditado. |
| Suministro | Máximo propuesto y aprobado de diseño 42 000 000 000 000. No hay suministro emitido o circulante verificable. Dejar vacíos los campos opcionales correspondientes a emisión actual. |
| Código | https://github.com/Rocket-Harbor-420/Ajolopeso |
| Documentación | https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ajop-launch.html |
| Contacto social | El perfil del fundador no se declara cuenta institucional. Omitir campos opcionales hasta confirmar una cuenta del proyecto. |
| Prioridad y publicidad | No solicitar servicio pagado, publicidad ni consentimiento de marketing. |
| Términos y privacidad | Revisar las condiciones y obtener confirmación para aceptar en el envío. El formulario incluye declaraciones de exactitud y aceptación de la metodología. |

## Descripción propuesta en inglés

Ajolopeso is a digital payments infrastructure project created by José Roberto de la Vega Arvizu. It develops tools that help merchants and developers connect a payment request to a blockchain transaction and maintain a record of the resulting reconciliation. The project focuses on making the steps between creating an order, observing a payment and checking its status easier to understand and integrate.

The product includes a public demonstration environment for Ethereum-compatible test networks. Its API supports creating test orders and checking transaction receipts on an allowlisted set of networks. The documented networks include Base Sepolia, Ethereum Sepolia, Arbitrum Sepolia, Polygon Amoy, BNB Smart Chain Testnet and X Layer Testnet. These environments use test assets. The public API currently identifies commercial payments as unavailable and the AJOP contract as not deployed.

The project also maintains integration documentation and a public code repository. Developers can inspect the order and receipt verification logic, review the proposed interfaces and evaluate how a merchant might incorporate payment status into an application. The intended workflow associates a payment with an order and checks properties such as network, asset, recipient, amount and confirmation status. Production support requires a separately validated deployment and operational controls.

For example, a merchant integration can create an order with an expected payment amount and destination, then use the verification interface to compare a submitted transaction receipt against those expectations. A reconciliation record is intended to distinguish a pending transaction from a completed payment and prevent the same receipt from being credited twice. The demonstration provides a way to examine this workflow before a commercial integration is activated.

AJOP is the proposed ecosystem asset. The approved design sets an absolute maximum of 42 trillion units and an initial allocation of 5 percent to the operator. The remaining 95 percent is intended for issuance through purchases using supported stablecoins, at a proposed rate of 100 AJOP per nominal stablecoin unit. The candidate design allocates external purchase proceeds among a managed treasury, a community development budget and liquidity. DAO-funded purchases would direct their payment entirely to the treasury. These are design parameters and do not establish a market price or guarantee liquidity.

The proposed governance mechanism allows holders to commit AJOP for a fixed period and reserve voting capacity for development proposals. The candidate includes restrictions on reuse of voting capacity and on the execution of approved spending. The design remains subject to deployment and verification. No live governance, token sale, circulating supply, exchange listing or external market volume is claimed in this application.

The next technical steps are to confirm the deployment network and operational roles, create and verify the contracts, and establish the liquidity and monitoring arrangements required for a commercial launch. The project intends to make the contract address and transaction evidence available through its official website when those steps are complete. Any future market listing will depend on the relevant platform's independent review.

## Evidencia y seguimiento

- [Estado de la API](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/api/v1/health) y [metadatos](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/api/v1/project).
- [Cronología documentada](https://github.com/Rocket-Harbor-420/Ajolopeso/blob/main/docs/roadmap.md), cuya fecha inicial conservada no acredita constitución o lanzamiento de token.
- [Criterios de CoinMarketCap](https://support.coinmarketcap.com/hc/en-us/articles/360043659351-Listings-Criteria) y [formulario oficial](https://support.coinmarketcap.com/hc/en-us/requests/new?ticket_form_id=360000493112). El formulario permite `NA` para un contrato aún inexistente. Una ficha preliminar no implica mercado rastreado.
- No se ha enviado solicitud ni aceptado condiciones. Tras el envío, conservar el número de ticket y evitar duplicados. Solicitar una actualización cuando exista evidencia de contrato y mercados reales.
