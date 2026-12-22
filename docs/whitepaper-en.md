# Ajolopeso · verifiable digital payments

Version 3 · December 22, 2026

Project creator and director José Roberto de la Vega Arvizu

## Purpose

Ajolopeso develops tools that help merchants and integrators match digital-asset transfers to orders. The merchant specifies the amount, asset, network and recipient. The payer authorizes the transfer from their wallet. The system checks the network receipt against the order and verifies confirmation before reconciliation.

Reconciliation helps investigate pending payments and prevent duplicate credit. The merchant retains the commercial decision to fulfill the order.

## Product and operations

The project operates institutionally under its creator's direction. It maintains API, SDK and verification tools, documentation and merchant integrations. The [public demo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) uses a test network. General intake on the published Base/USDC commercial API remains paused. The complete commercial flow requires authorized activation of controls and reconciliation of a real payment.

The architecture separates the order, network transfer and receipt verification. Verification checks network, asset, recipient, amount and confirmation status. An integration must retain the order identifier and prevent duplicate fulfillment. See the [operating status](launch/production-operation-status-2026-12-20.md) and [operations mandate](operations/operating-role.en.md).

## AJOP and distribution

AJOP is deployed on Base Mainnet, chain 8453, at [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B). The [launch](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) created the token and sale. The earlier coordinator 0x163665C04D4355dB1424D480e19417a0Ac97f2AB is historical. In the [Base observation](launch/ajop-market-evidence-20261222.json), the sale was open and its USDC received counter was zero. The primary provider marked the block finalized and the peer agreed on its hash and state, although its reported finalized head lagged.

The maximum is 42,000,000,000,000 AJOP. The design assigns 5% to the operator, 5% to a team vault releasable after full distribution and 90% to progressive minting through purchases.

The contract sets 100 AJOP per USDC. The deployed sale allocates USDC 50% to the vault with no withdrawal path, 25% to the team recipient and 25% to the governance-controlled budget. The proposed DAO purchase route allocating 100% to treasury has no separate implementation in this sale.

The budget contract uses a seven-day voting period, a two-day execution delay and 1% quorum. Participants can lock AJOP for 365 days without rewards. Each disbursement requires sufficient votes, locked collateral and available funds. The deployed system does not provide liquidity automatically. A secondary market requires inventory and a separately authorized operation. DEX Screener returned no Base pairs for AJOP in the recorded query.

See [parameters and risks](tokenomics-en.md) and the [coordinator](../src/launch/AjopDirectLaunchCoordinator.sol).

## Market and funding

The team reported USD 240,000 in market capitalization. Observed price and circulating supply have yet to corroborate the figure. Maximum supply multiplied by the design rate implies a theoretical fully diluted valuation of 420,000,000,000 USDC. Neither figure represents funds received.

The commercial model includes integration, reconciliation and support, alongside external funding subject to each counterparty's terms. Only settled and reconciled external payments are recorded as funds received. The project seeks relationships with merchants and digital-asset platforms. Each listing requires confirmation from the relevant platform.

## Risks and next steps

Contracts may contain defects and transactions may be irreversible. Liquidity depends on inventory and market conditions. Price, parity, buybacks, returns and listings are not guaranteed. Legal and tax conditions require assessment in each jurisdiction.

The next milestone is to verify independent demand, liquidity conditions and reconciliation of external payments. The operator retains control of signatures and recovery.

[Versión en español](whitepaper-es.md) · [Public repository](https://github.com/Rocket-Harbor-420/Ajolopeso) · [Institutional site](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)

This document describes the project and its plans. It is not an investment or AJOP sale offer.
