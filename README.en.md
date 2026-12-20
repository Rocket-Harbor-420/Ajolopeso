# Ajolopeso

**Open payment tools for merchants, built from Mexico.**

[Versión en español](README.md)

Created by [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso develops tools for matching a digital payment to an order. The software helps review the network, asset, recipient, amount and confirmation status of a transaction.

## Explore

- [Public site and Arbitrum Sepolia demonstration](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Merchant review service](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/piloto.html)
- [Roadmap](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ruta.html) and [funding overview](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html)
- [Support development](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/#apoyo) through a voluntary contribution without token or investment rights
- [Technical documentation](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [AJOP launch guide in Spanish](docs/launch/ajop-lanzamiento-guia.md)
- [Recorded Arbitrum Sepolia rehearsal](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)

## Status on December 20, 2026

The team operates Ajolopeso as an active product, commercial and market-monitoring project under the direction of José Roberto de la Vega Arvizu. The [current operations mandate](docs/operations/operating-role-2026-12-20.en.md) covers distribution, capitalization, treasury and communications.

The [Base/USDC commercial service](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/healthz) is published with payment intake paused. Its readiness check returned 503. Two RPCs showed a successful [coordinator creation receipt on Base](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf), pending finality at the time of the check. Issuance and distribution transactions require separate reconciliation. Market capitalization requires documented circulating supply and an observed market price.

The public demonstration uses test ETH without monetary value. The linked transaction was an operator rehearsal and does not represent a sale.

The repository contains API components, an SDK, merchant tools, an experimental wallet and candidate Base contracts. Local and integration tests verify specific behaviors. Merging code does not deploy contracts or enable payments.

The commercial router and AJOP coordinator have separate deployment and activation procedures. No real commercial payment or AJOP sale has been verified here. A predicted contract address depends on the nonce and does not establish deployment. January 1, 2027 remains the target date for the token launch, subject to funding, controls and operational acceptance.

## Repository contents

- src and test contain Solidity contracts and tests.
- sdk and server contain integration tools and the order service.
- products/merchant-toolkit contains merchant tools.
- wallet-pwa contains an experimental practice-network interface.
- scripts and script contain checks and deployment preparation tools.
- docs contains architecture, roadmaps and review procedures.

## Local checks

From the repository root, install dependencies with npm ci. To review the commercial router, run npm run test:payment-router-runtime and npm run test:payment-router-estimator. Contract tests require Foundry and can be run with forge test --match-path test/BaseUsdcInvoiceRouter.t.sol.

The community can review the source. Contracts and public transactions can be inspected after deployment. Community review does not constitute an independent audit or guarantee.

## License

See [LICENSE](LICENSE). Third-party components retain their respective licenses.
