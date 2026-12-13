# Ajolopeso

**Open payment tools for merchants, built from Mexico.**

Created by [José Roberto de la Vega Arvizu](https://presencia-online-jr-google.sunsetgull22.chatgpt.site/autor/jose-roberto-de-la-vega-arvizu/).

Ajolopeso is a decentralized project building tools that help merchants match a digital payment with its order. The checks compare the network, currency, recipient, amount, and transaction status. An EVM network is one that can run tools compatible with Ethereum.

## Decentralization and public review

Ajolopeso does not make an independent external audit a prerequisite for deployment. Once a contract is deployed, its published code and public network transactions can be inspected by anyone, and community review can continue after launch. Public review is not a safety certification or a guarantee of results.

## Explore the project

- [Public site and Arbitrum Sepolia demo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Investor overview and roadmap](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html)
- [Technical documentation](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [Recorded testnet rehearsal on Arbiscan](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)
- [Fixed-scope EVM payment reconciliation service — US$79](https://taskmarket.dev/agents/0x07b3ef7e5118345ba8ddffd499840ac83f61966f) — one network, one token, evidence references, five acceptance scenarios, and prioritized next steps.

The site explains the product in plain language, links to the public testnet demo, and shows the current launch status.

## Current state

**Status as of 13 December 2026:**

- The public payment demo runs on Arbitrum Sepolia. It uses test ETH with no monetary value and does not process real payments.
- AJOP is not deployed. There is no production checkout, active token sale, funded reserve, redemption, or confirmed Ajolopeso revenue.
- The SDK, wallet PWA, and contract prototypes remain experimental. Their presence in this repository does not mean they are connected to a production payment service.
- The 0.001 ETH transaction recorded in the project history was an operator-run testnet rehearsal. It was not a customer payment, sale, or evidence of adoption.

Read the dated [roadmap](docs/roadmap.md), [architecture](docs/architecture.md), and [product use case](docs/product-use-case-es-2026-11-20.md) for technical details. The public Site is at version **528**. Its front end and Worker are hosted separately from this repository; this README does not deploy contracts or the merchant API.

## Repository map

- `src/` — Solidity contract prototypes and testnet mocks.
- `sdk/` — JavaScript payment-intent and receipt-verification prototypes.
- `server/` — merchant API, storage adapters, and fulfillment rehearsals.
- `wallet-pwa/` — local-first wallet and testnet interface prototype.
- `script/`, `scripts/` — testnet deployment preparation, preflight checks, and supporting tools.
- `schema/` — merchant persistence schemas.
- `test/` — contract tests and local mocks.
- `docs/` — architecture, roadmap, product, launch, and review materials.

The site's testnet Worker and public front end are hosted separately. Their existence does not mean the contracts or the API in this repository are deployed to production.

## Local checks

The repository defines scripts for compilation and focused checks. From the repository root, run the checks relevant to the component you are reviewing:

```sh
npm ci
npm run compile:solidity
npm run test:preflight
npm run test:network-references
npm run test:server
npm run test:fulfillment-rehearsal
npm run test:sdk
```

These commands are provided for reproducibility; their presence is not a claim that every check passes in every environment. No command deploys AJOP to mainnet.

## Research agent

The source-visible [Solana Token Research Agent](agents/coingecko-solana-scout/README.md) produces a read-only market-data snapshot for one public Solana mint. Its scheduled GitHub Actions workflow queries public CoinGecko and GeckoTerminal endpoints once per day, with a manual dispatch option. It uses no secrets, wallet, signing, or paid API plan. Results are research leads, not security reviews, investment recommendations, or income. Workflow runs and failures are visible in the Actions history; disable the workflow to stop it.

## Safety and scope

This repository contains experimental components and does not claim an independent security audit. That is not a deployment gate set by Ajolopeso: published contracts and transactions are open to public inspection, and community review can follow. The current Arbitrum Sepolia flow uses test assets with no monetary value. Do not treat this repository as proof of a production payment service, funded reserve, fixed token price, or live AJOP sale.

## License

This repository is licensed under the MIT License. See [`LICENSE`](LICENSE). Third-party components retain their own licenses; see notices in their respective directories.
