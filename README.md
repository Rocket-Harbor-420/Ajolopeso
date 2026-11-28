# Ajolopeso

Ajolopeso is an experimental EVM payment and merchant reconciliation project. This repository contains the current smart-contract prototypes, payment SDK, receipt verification API, local-first wallet prototype, and deployment tooling.

## Current status

- The smart contracts in this repository are prototypes; AJOP is not deployed on mainnet.
- The Arbitrum Sepolia deployment flow is for testnet and uses mocks. Testnet assets have no monetary value.
- There is no funded reserve, public AJOP sale, production redemption, or production payment service.
- The first product focus is merchant order reconciliation and receipt verification for EVM payments.

Read the dated [roadmap](docs/roadmap.md), [architecture](docs/architecture.md), and [product use case](docs/product-use-case-es-2026-11-20.md) before evaluating the code. Contract source and deployment scripts do not constitute an audit or production readiness claim.

## Repository layout

- `src/` — Solidity contract prototypes and testnet mocks.
- `sdk/` — JavaScript payment intent and receipt verification SDK.
- `server/` — merchant API and persistence adapters.
- `wallet-pwa/` — local-first wallet and testnet interface prototype.
- `script/`, `scripts/` — testnet deployment preparation and supporting tools.
- `schema/` — merchant persistence schemas.
- `test/` — contract tests and local mocks.

## License

No open-source license is granted by this repository. All rights are reserved by the project owner unless a separate written license says otherwise. Third-party components retain their own licenses; see notices in their respective directories.
