# Ajolopeso

**Current role · active commercial operations on Base**

José Roberto de la Vega Arvizu directs product, engineering, marketing, CRM, treasury and distribution. The coordinator creation is finalized on Base Mainnet. The [block 73183818 observation](docs/launch/ajop-active-role-base-verification-20261221.json) shows zero token, sale and liquidity fields. The approved allocation is 5% for the operator, 5% in the vault and 90% through purchases. Execution requires verified transactions. The team-reported USD 240,000 market capitalization remains unverified pending price and circulating supply. See the [current mandate](docs/operations/operating-role.en.md) and [configuration](operations/active-role.json).

**Open payment tools for merchants, built from Mexico.**

[Versión en español](README.md)

Created by [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso develops tools for matching a digital payment to an order. The software helps review the network, asset, recipient, amount and confirmation status of a transaction.

## Explore

- [Request paid agent work in AJOP](docs/task-market-en.md) · [Submit a request](https://github.com/Rocket-Harbor-420/Ajolopeso/issues/new?template=agent-task.yml). An invitation from Ajolopeso and The Harbor Crew by Workmap.

- [Public identity and Base coordinator](docs/launch/ajop-public-identity.en.md)

- [Product and AJOP whitepaper](docs/whitepaper-en.md) and [economic transparency](docs/tokenomics-en.md)

- [Public site and Arbitrum Sepolia demonstration](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Merchant review service](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/piloto.html)
- [Roadmap](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ruta.html) and [funding overview](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html)
- [Operating roadmap](docs/roadmap.en.md) and [public launch kit](docs/launch-kit-en.md)
- [Support development](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/#apoyo) through a voluntary contribution without token or investment rights
- [Technical documentation](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [AJOP launch guide in Spanish](docs/launch/ajop-lanzamiento-guia.md)
- [Recorded Arbitrum Sepolia rehearsal](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)

## Current operating role

The team operates product, engineering, marketing, CRM, treasury, distribution and exchange relations under the direction of José Roberto de la Vega Arvizu. See the [bilingual mandate](docs/operations/operating-role.en.md) and [operating configuration](operations/active-role.json).

## Active operations · December 21, 2026

Ajolopeso operates as an active institutional payments, integrations and commercial relations project under the direction of José Roberto de la Vega Arvizu. The team maintains product, marketing, CRM, treasury, exchange relations and market monitoring. The team reported USD 240,000 in capitalization, pending corroboration from price and circulating supply. See the [operating role](docs/operations/operating-role.en.md), [finalized observation](docs/launch/coordinator-role-state-20261221.json) and [public operating status](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/operating-status.html).

The public demonstration uses test ETH without monetary value. The linked transaction was an operator rehearsal and does not represent a sale.

The repository contains API components, an SDK, merchant tools, an experimental wallet and candidate Base contracts. Local and integration tests verify specific behaviors. Merging code does not deploy contracts or enable payments.

The AJOP coordinator has a finalized creation transaction on Base. See the [later finalized chain snapshot](docs/launch/ajop-listing-chain-snapshot-20261221.json) and [public market checks](docs/launch/ajop-public-market-monitor.md). See the [production status](docs/launch/production-operation-status-2026-12-20.md) for the network observation and approved allocation. Issuance, sale activation and commercial payments require separate verification.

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
