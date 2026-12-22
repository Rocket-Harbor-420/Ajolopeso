# Ajolopeso

**Institutional operations · AJOP deployed on Base Mainnet**

José Roberto de la Vega Arvizu directs product, engineering, marketing, CRM, treasury and distribution. The [public identity](docs/launch/ajop-public-identity.en.md) identifies the token, coordinator and launch transaction. The [dated market observation](docs/launch/ajop-market-evidence-20261222.json) documents the observed state and its limits.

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

## Active operations · December 22, 2026

AJOP is an ERC-20 on Base Mainnet (chain ID 8453), at [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B). The [launch transaction](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) and [sale activation](https://basescan.org/tx/0xed592344711cd41f4ba7f11fb487eaef5bfeca668978bdf3a9c75aa07fc3ce21) are recorded separately.

The maximum supply is 42 trillion AJOP. The observed initial mint was 4.2 trillion, with 2.1 trillion allocated to the operator and 2.1 trillion held in the team vault. The remaining 37.8 trillion is distributed through purchases under the contract. The contract quote is 100 AJOP per USDC. At block 73663758 the USDC received counter was zero and the vault had not been released. See the [deployment evidence](docs/launch/ajop-direct-base-deployment-20261222.json) and [chain observation](docs/launch/ajop-market-evidence-20261222.json).

The contract quote does not establish a traded price. DEX Screener returned no indexed Base pairs in that check. Market capitalization and circulating supply require independent data and a documented methodology. The earlier team-reported USD 240,000 figure remains uncorroborated.

The payment demo uses test ETH on Arbitrum Sepolia. Base token operations and product payment features have separate verification requirements. The repository contains API and SDK components, merchant tools, an experimental wallet and contracts. Merging code alone does not enable payments.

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
