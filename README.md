# Ajolopeso

**Open payment tools for merchants, built from Mexico.**

Created by [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso builds tools that help merchants confirm whether a digital payment matches an order. The software checks the payment network, currency, receiving address, amount and confirmation status. An Ethereum-compatible network (EVM) can run many of the same applications as Ethereum.

## Public code and community participation

Ajolopeso is decentralized: after deployment, anyone can inspect the published contract (the program that applies the token rules) and public transactions, follow activity, and share findings with the community. The community can review the project from launch onward. Before enabling real funds, Ajolopeso plans to publish the exact code, network and permissions, and prepare payment monitoring, pause and recovery procedures. Community review is open participation, not a certification or a guarantee.

## Explore the project

- [Public site and Arbitrum Sepolia demo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Merchant payment review service](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/piloto.html) — a documented service that compares a confirmed payment with its order.
- [Launch roadmap](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ruta.html) · [Funding overview](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html) · [Support Ajolopeso’s development](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/en.html#apoyo) — voluntary BTC on Bitcoin or native ETH/USDC on Base; no token or investment rights.
- [AJOP launch guide](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ajop-launch.html) · [Guía en español](docs/launch/ajop-lanzamiento-guia.md) — the prepared Base contract, distribution and remaining launch decisions.
- [Technical documentation](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [Recorded testnet rehearsal on Arbiscan](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)
- [Fixed-scope EVM payment reconciliation service — US$79](https://taskmarket.dev/agents/0x07b3ef7e5118345ba8ddffd499840ac83f61966f) — one network, one token, evidence references, five acceptance scenarios, and prioritized next steps.

The public site explains the product in plain language, links to the testnet demo, and shows the current launch status.

## Current state

**Status as of 15 December 2026:**

- The public payment demo runs on Arbitrum Sepolia. It uses test ETH, which has no monetary value, and does not process real payments.
- The main branch now includes a Base USDC merchant-payment toolkit, checkout and API components, SDK, command-line tools, connectors, and a container workflow.
- GitHub Actions built the API container, started it with a disposable PostgreSQL database, applied the schema and confirmed API readiness against Arbitrum Sepolia. This confirms the build and isolated testnet startup; the API is not deployed to production and the workflow did not make a Base payment.
- AJOP is not deployed. There is no production checkout, active token sale, funded reserve, redemption or confirmed Ajolopeso revenue.
- The public source now includes a Base launch factory for a fixed-supply token, a USDC sale, a developer vesting schedule and a milestone vault. Automated contract tests passed in GitHub Actions. The operator must still approve the final allocations, addresses, sale terms and transaction fees. No factory or token was deployed by these checks.
- The public API currently reports order and receipt checks on six Ethereum-compatible practice networks; production payments are unavailable and no token contract is deployed. The SDK, wallet PWA and contract proposals are separate components, not production services simply because their source is in this repository.
- The 0.001 ETH transaction in the project history was an operator-run testnet rehearsal. It was not a customer payment, sale or evidence of adoption.

Read the [roadmap](docs/roadmap.md), [architecture](docs/architecture.md), [product use case](docs/product-use-case-es-2026-11-20.md) and [launch factory guide](docs/launch/ajop-launch-factory.md) for more detail. The public Site is at version **557** as of 15 December 2026. Its front end and Worker are hosted separately from this repository; updating this README or merging code does not deploy the merchant API or smart contracts.

## Technical terms, in plain language

- **EVM:** the Ethereum Virtual Machine, the software environment that runs Ethereum apps; compatible networks can run many of those same apps.
- **API:** a way for one application to request information or an action from another.
- **SDK:** a set of ready-to-use tools that helps developers connect an application to a service.
- **Testnet:** a practice network that uses test assets with no monetary value.
- **Payment receipt:** the public network record for a transfer.
- **Payment reconciliation:** checking whether the network, currency, receiving address, amount and status in that record match the order.

## Repository map

- `src/` — smart contracts for the prepared Base launch, payment tools and practice examples.
- `sdk/` — tools that help another application create a payment request and check its public payment record.
- `server/` — the merchant payment service (API), order storage and delivery workflow.
- `products/merchant-toolkit/` — merchant checkout, command-line tools and payment connectors.
- `wallet-pwa/` — experimental browser wallet interface for practice networks.
- `script/`, `scripts/` — deployment preparation, readiness checks and supporting tools.
- `schema/` — merchant data-storage schemas.
- `test/` — contract tests and local simulations.
- `docs/` — architecture, roadmap, product, launch and review materials.

The public demo testnet Worker and front end are hosted separately. Their existence does not mean the production contract or merchant API in this repository is deployed.

## Local checks

The repository defines scripts for compiling and focused checks. From the repository root, run the checks relevant to the component you are reviewing:

```sh
npm ci
npm run compile:solidity
npm run test:preflight
npm run test:network-references
npm run test:server
npm run test:fulfillment-rehearsal
npm run test:sdk
```

These commands support independent review. Their presence does not mean every check passes in every environment, and no command deploys AJOP to mainnet.

## Research agent

The source-visible [Solana Token Research Agent](agents/coingecko-solana-scout/README.md) produces a read-only market-data snapshot for one public Solana mint. Its scheduled GitHub Actions workflow queries public CoinGecko and GeckoTerminal endpoints once per day, with a manual dispatch option. It uses no secrets, wallet, signing or paid API plan. The data is a starting point for research, not investment advice or income. Workflow runs and failures are visible in the Actions history; disable the workflow to stop it.

## Product status and scope

This repository contains public product code at different stages. The current Arbitrum Sepolia demo uses practice assets with no monetary value. AJOP is not deployed, and there is no production checkout, funded reserve, redemption or live sale. After deployment, the contract source and public transactions will be available for anyone to inspect. Do not treat this repository as proof of a live payment service, a fixed token price or future token value.

## License

This repository is licensed under the MIT License. See [`LICENSE`](LICENSE). Third-party components retain their own licenses; see notices in their respective directories.
