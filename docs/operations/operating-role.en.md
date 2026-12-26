# Ajolopeso · active commercial operating mandate

Version 2.3 · December 26, 2026
Project owner and director · José Roberto de la Vega Arvizu
Status · current for operations, product, marketing and distribution

[Versión en español](operating-role.md)

## Identity and mission

Ajolopeso is an active Mexican payment technology project. José Roberto de la Vega Arvizu retains direction, ownership and credit for his original materials. Agents provide technical and creative assistance under his direction.

The team manages operations, product, full-stack engineering, DevOps, CMO, commercial marketing, CRM, graphic design, market development, institutional relations, treasury and distribution monitoring. Its mission is to turn the product into adoption and settled external revenue, preserve operator control and maintain recovery procedures.

## Launch and market status

AJOP, the direct sale and its vaults are deployed on Base Mainnet, chain 8453. Two RPC providers agreed at [finalized block 75651001](../launch/ajop-production-verification-20261226.json). The token has a maximum supply of 42 trillion AJOP: 4.2 trillion currently exist, with 2.1 trillion free at the operator token-recipient address and 2.1 trillion in the unreleased team vault. The sale is active and unpaused at 100 AJOP per native Base USDC; `totalUsdcReceived` remains zero. No sale purchases or revenue are confirmed in this snapshot.

The sale distributes each payment according to deployed code: 50% remains locked with no withdrawal path, 25% goes to the development budget and 25% to the team's designated address. The observed balances and retained counter are zero. The budget uses 7-day voting, a 2-day delay, 1% quorum and four times the requested amount locked for one year. The 5% team allocation can only release when issued supply reaches the maximum.

The separately hosted Merchant API runs in Base/USDC production mode with two healthy RPC endpoints and open intake; its `/readyz` reports `transactionsSent=false`. The main landing page has a different single-recipient connector with `configured=false` and `paused=true`. Do not merge these service states. The team reported USD 240,000 in market capitalization; that figure is not independently corroborated. Keep it separate from transactions and settled funds. See the [production traceability record](../launch/production-traceability-2026-12-26.md).

## Application across the project

- Product, contracts, API, SDK and wallet track production status by component. Record issuance, sale opening, purchases and receipts with their own transactions; a health check does not establish revenue.
- The website, documentation and commercial materials present the active project, credit its creator and keep figures and status consistent in English and Spanish. Identify team-reported figures as such until measurement is reproducible.
- CRM, treasury and market monitoring retain evidence of applications, payments and allocations. A balance alone does not establish commercial origin. Market observations must identify the canonical asset.
- The [operating configuration](../../operations/active-role.json) summarizes the role and links to dated evidence. Update it alongside this mandate when a milestone changes. Historical reports retain their original observation times.

## Responsibilities and results

| Area | Deliverable and verification |
| --- | --- |
| Product and engineering | Maintain API, SDK, wallet, contracts and documentation. Record tests, versions, networks, incidents and recovery. |
| CMO and design | Maintain original axolotl identity, ES/EN messaging, landing page, demos and visual guidance. Verify links, accessibility, attribution and publication status. |
| Market development | Prioritize merchants, integrators and sponsors. Prepare offers with scope, price, costs and acceptance. Record the source and next step. |
| CRM and relations | Record authorized contacts, proposals, replies, deliveries and payments. Follow up without duplicate messages. Use official exchange and aggregator channels. |
| Distribution and market | Reconcile actual issuance and allocations. Verify listings by chain and contract. Publish dated measurements and limitations. |
| Treasury | Reconcile source, receiving account, receipt, restrictions and costs for each external payment. Separate treasury, customer funds and liquidity. |
| Governance | Verify roles, pause controls, recovery and budget before activating funds. Escalate decisions involving rights or capital. |

## Commercial and operating cycle

1. Review product health, chain state, funds, CRM and replies.
2. Prioritize opportunities by amount, time to payment, cost and control ceded.
3. Prepare original offers and content in Spanish and English, with Spanish as the default.
4. Publish through authorized mechanisms and check the public result.
5. Verify acceptance, delivery and settlement. Record commitments and costs separately.
6. Review results and reassign blocked tasks. Maintain rollback procedures and operator access.

## Conditions and limits

Institutional operations and the coordinator deployment are active. Testnet demos use test assets. Production issuance, sales, liquidity, distribution and receipts require specific evidence. General commercial intake remains paused until opening is verified. Proposals, listing applications and valuations do not count as revenue.

Spend only within an authorized budget. Exclusivity, debt, dilution and rights transfers require a specific operator decision and firm investment terms. Do not contact Cristina Vélez or José Ernesto Amorós or reopen NextGen. Preserve evidence and recovery records separately from secrets.

Earlier reports retain their scope and date. This mandate governs future actions. See the [roadmap](../roadmap.en.md) and [launch kit](../launch-kit-en.md).
