# Ajolopeso

**EVM payment requests and merchant order reconciliation, explored from Mexico.**

Ajolopeso is an experimental project exploring how a merchant can match a digital order with an on-chain payment receipt: network, asset, recipient, amount, and confirmation status.

## Explore the project

- [Public site and Arbitrum Sepolia demo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)
- [Investor overview and roadmap](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html)
- [Technical documentation](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/docs/)
- [Recorded testnet rehearsal on Arbiscan](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33)

The site is the fastest way to understand the current product hypothesis, try the public testnet flow, and see what remains before any production use.

## Current state

**Status as of 27 November 2026:**

- A public demonstration creates payment requests on Arbitrum Sepolia and checks testnet receipts. Test ETH has no monetary value.
- On 23 November 2026, the project operator completed a 0.001 ETH testnet rehearsal. Repeating the same transaction hash did not create a second accepted payment. This is a project-run test, not a customer payment, sale, or evidence of adoption.
- AJOP is not deployed. There is no production checkout, active token sale, funded reserve, redemption, or confirmed Ajolopeso revenue.
- The SDK, local-first wallet PWA, and contract prototypes are experimental components. They are not all connected to the public demonstration and are not production-ready.
- The Hotmart EVM operations kit is a manual guide with worksheets and test scenarios; it does not query an RPC or reconcile payments automatically.

Read the dated [roadmap](docs/roadmap.md), [architecture](docs/architecture.md), and [product use case](docs/product-use-case-es-2026-11-20.md) for details and dependencies. The roadmap's version 237 entry is a historical snapshot checked at 18:39 Mexico City time on 27 November 2026. The public Site is now at version **244**, verified at 20:16 Mexico City time on 27 November 2026, from Site source commit `69de018c44290cc4795a3828145c001a30ef1b1c`. The Site front end and Worker are hosted separately from this repository; this update does not change or imply deployment of the contracts or API in this repository.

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

This code is experimental and has not been presented as an independent security audit. The Arbitrum Sepolia flow uses test assets without monetary value. Do not use this repository as evidence of a production payment service, a funded reserve, a guaranteed token price, or a live AJOP offering.

## License

This repository is licensed under the MIT License. See [`LICENSE`](LICENSE). Third-party components retain their own licenses; see notices in their respective directories.
