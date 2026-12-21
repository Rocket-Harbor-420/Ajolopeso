# Ajolopeso · verifiable digital payments

Version 2 · December 21, 2026

Project creator and director José Roberto de la Vega Arvizu

## Purpose

Ajolopeso develops tools that help merchants and integrators match digital-asset transfers to orders. The merchant specifies the amount, asset, network and recipient. The payer authorizes the transfer from their wallet. The system checks the network receipt against the order and verifies confirmation before reconciliation.

Reconciliation helps investigate pending payments and prevent duplicate credit. The merchant retains the commercial decision to fulfill the order.

## Product and operations

The project operates institutionally under its creator's direction. It maintains API, SDK and verification tools, documentation and merchant integrations. The [public demo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) uses a test network. General intake on the published Base/USDC commercial API remains paused. The complete commercial flow requires authorized activation of controls and reconciliation of a real payment.

The architecture separates the order, network transfer and receipt verification. Verification checks network, asset, recipient, amount and confirmation status. An integration must retain the order identifier and prevent duplicate fulfillment. See the [operating status](launch/production-operation-status-2026-12-20.md) and [operations mandate](operations/operating-role.en.md).

## AJOP and distribution

The launch coordinator is deployed on Base Mainnet, chain 8453, at `0x163665C04D4355dB1424D480e19417a0Ac97f2AB`. Its [creation receipt](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) establishes the coordinator deployment. The [finalized block 73137799 observation](launch/ajop-listing-chain-snapshot-20261221-coinbase.json) records zero token, sale, liquidity, budget and proceeds fields. Issuance and opening require subsequent operations.

The approved maximum is 42,000,000,000,000 AJOP. The design allocates 5% to the operator, transferable after issuance, 5% to a team vault releasable after paid distribution is complete, and 90% to progressive minting through purchases. The design rate is 100 AJOP per USDC. The sale starts paused and requires an authorized operation to open.

The designed public sale allocates 50% of USDC to retained treasury, 25% to liquidity and 25% to a governance-controlled budget. The proposal for DAO purchases routes 100% to treasury. The current public sale code has no separate route for those purchases. The designed governance parameters are seven days of voting, a two-day delay and 1% quorum. AJOP committed for voting is locked for 365 days without rewards. Liquidity requires separate AJOP inventory. See [economic parameters and risks](tokenomics-en.md) and [coordinator code](../src/launch/AjopProgressiveLaunchCoordinator.sol).

## Market and funding

The team reported USD 240,000 in market capitalization. Observed price and circulating supply have yet to corroborate the figure. Maximum supply multiplied by the design rate implies a theoretical fully diluted valuation of 420,000,000,000 USDC. Neither figure represents funds received.

The commercial model includes integration, reconciliation and support, alongside external funding subject to each counterparty's terms. Only settled and reconciled external payments are recorded as funds received. The project seeks relationships with merchants and digital-asset platforms. Each listing requires confirmation from the relevant platform.

## Risks and next steps

Contracts may contain defects and transactions may be irreversible. Liquidity depends on inventory and market conditions. Price, parity, buybacks, returns and listings are not guaranteed. Legal and tax conditions require assessment in each jurisdiction.

The next milestone is to verify authorized issuance, resulting contracts and roles. Commercial opening, liquidity and reconciliation of real payments then require verification. The operator retains control of signatures and recovery.

[Versión en español](whitepaper-es.md) · [Public repository](https://github.com/Rocket-Harbor-420/Ajolopeso) · [Institutional site](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)

This document describes the project and its plans. It is not an investment or AJOP sale offer.
