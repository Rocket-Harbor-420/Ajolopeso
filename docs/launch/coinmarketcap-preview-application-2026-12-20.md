# Ajolopeso · expediente para solicitud preliminar de CoinMarketCap

Estado del 20 de diciembre de 2026. Borrador para el formulario oficial, sin enviar. CMC conserva la decisión sobre la ficha. El objetivo es solicitar una ficha Preview/Untracked, sujeta a su evaluación.

## Campos de la solicitud

| Campo | Valor propuesto |
|---|---|
| Tipo | New Listing · Add cryptoasset |
| Correo de contacto publicado | `harboristhelaw@outlook.com` |
| Asunto | Ajolopeso - AJOP - Add cryptoasset |
| Relación | Authorized project operations representative acting on the instructions of founder José Roberto de la Vega Arvizu. |
| Fecha de lanzamiento del proyecto | Propuesta para confirmar: 28 de noviembre de 2026, fecha UTC del [commit de publicación del código y whitepaper](https://github.com/Rocket-Harbor-420/Ajolopeso/commit/b73a6c784ae3c7824b7d95df1d4326831f63feca). La [cronología](https://github.com/Rocket-Harbor-420/Ajolopeso/blob/main/docs/roadmap.md) conserva un paquete de landing del 1 de octubre. Son hitos documentales y no acreditan la fecha de lanzamiento del token. El operador debe confirmar cuál representa el lanzamiento del proyecto. |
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
| Contactos publicados | [X del creador](https://x.com/GodHarborx) y [contacto comercial publicado](https://t.me/s3wharbor), enlazados desde el sitio oficial. El formulario exige Twitter y Chat. Explicar su función en la evidencia; no afirmar que son comunidades institucionales independientes. |
| Prioridad y publicidad | No solicitar servicio pagado, publicidad ni consentimiento de marketing. |
| Términos y privacidad | Revisar las condiciones y obtener confirmación para aceptar en el envío. El formulario incluye declaraciones de exactitud y aceptación de la metodología. |

## Descripción propuesta en inglés

Ajolopeso is a digital payments infrastructure project created by José Roberto de la Vega Arvizu. It develops tools that help merchants and developers connect a payment request to a blockchain transaction and maintain a record of the resulting reconciliation. The project focuses on making the steps between creating an order, observing a payment and checking its status easier to understand and integrate.

The product includes a public demonstration environment for Ethereum-compatible test networks. Its API supports creating test orders and checking transaction receipts on an allowlisted set of networks. The documented networks include Base Sepolia, Ethereum Sepolia, Arbitrum Sepolia, Polygon Amoy, BNB Smart Chain Testnet and X Layer Testnet. These environments use test assets. The public API currently identifies commercial payments as unavailable and the AJOP contract as not deployed.

The project also maintains integration documentation and a public code repository. Developers can inspect the order and receipt verification logic, review the proposed interfaces and evaluate how a merchant might incorporate payment status into an application. The intended workflow associates a payment with an order and checks properties such as network, asset, recipient, amount and confirmation status. Production support requires a separately validated deployment and operational controls.

For example, a merchant integration can create an order with an expected payment amount and destination, then use the verification interface to compare a submitted transaction receipt against those expectations. A reconciliation record is intended to distinguish a pending transaction from a completed payment and prevent the same receipt from being credited twice. The demonstration provides a way to examine this workflow before a commercial integration is activated.

AJOP is the proposed ecosystem asset. The candidate in [PR 91](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/91) sets an absolute maximum of 42 trillion units. Five percent would be transferable by the operator at creation and a further 5 percent would remain in a team vault until distribution completes. Public purchases would issue four AJOP to buyers for every one AJOP issued for liquidity, within the cap. If all remaining supply were distributed through public purchases with no DAO purchases, the resulting allocation would be 72% buyers, 18% liquidity, 5% operator and 5% team. DAO purchases consume remaining supply and can change this allocation. The proposed public rate is 100 AJOP per USDC on Base. Public payments would be allocated 50% to treasury, 25% to liquidity and 25% to a development budget. A DAO-funded purchase would send 100% of its USDC to treasury. These candidate parameters do not establish a market price or guarantee liquidity.

The candidate governance mechanism uses proposal-specific AJOP locks for 365 days without rewards or reuse of voting capacity. The tested scenario uses seven days of voting, two days of execution delay and zero additional supply quorum. Distribution, governance, treasury controls, liquidity and deployment costs remain subject to operator approval. No live governance, token sale, circulating supply, exchange listing or external market volume is claimed in this application.

The next technical steps are to confirm the deployment network and operational roles, create and verify the contracts, and establish the liquidity and monitoring arrangements required for a commercial launch. The project intends to make the contract address and transaction evidence available through its official website when those steps are complete. Any future market listing will depend on the relevant platform's independent review.

## Evidencia y seguimiento

- [Estado de la API](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/api/v1/health) y [metadatos](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/api/v1/project).
- [Cronología documentada](https://github.com/Rocket-Harbor-420/Ajolopeso/blob/main/docs/roadmap.md), cuya fecha inicial conservada no acredita constitución o lanzamiento de token.
- [Criterios de CoinMarketCap](https://support.coinmarketcap.com/hc/en-us/articles/360043659351-Listings-Criteria) y [formulario oficial](https://support.coinmarketcap.com/hc/en-us/requests/new?ticket_form_id=360000493112). El formulario permite `NA` para un contrato aún inexistente. Una ficha preliminar no implica mercado rastreado.
- El 20 de diciembre se completó en el navegador la solicitud preliminar con el hito documental del 28 de noviembre, descripción, contactos publicados, máximo de diseño y ausencia de contrato y mercado. Se seleccionó Payments token y se rechazó la opción de pago prioritario. Las casillas Terms & Conditions y Privacy Notice quedaron sin marcar. No se pulsó Submit y no existe ticket. La aceptación de condiciones y privacidad requiere confirmación del operador en el momento del envío.
- No se ha enviado solicitud ni aceptado condiciones. Tras el envío, conservar el número de ticket y evitar duplicados. Solicitar una actualización cuando exista evidencia de contrato y mercados reales.
