# AJOP · economic transparency and production status

Current mandate · [Active commercial operations](operations/operating-role.en.md). Verify issuance, allocations and market data separately.

[Versión en español](tokenomics-es.md)

Updated 21 December 2026. Project creator José Roberto de la Vega Arvizu. This document describes the approved design and observed status. It is not a sale offer.

## Deployment status

The launch coordinator is deployed on Base Mainnet, chain 8453, at `0x163665C04D4355dB1424d480e19417a0Ac97f2AB`. Its [creation transaction](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) has a successful receipt. Two providers checked the code and roles. The coordinator is distinct from the AJOP token. In the [documented finalized read](launch/base-coordinator-finalized-20261220.json), the token, sale, liquidity, budget and proceeds fields were zero. Issuance and sale opening require subsequent operations.

## Planned supply and distribution

| Destination | Maximum planned amount | Condition |
| --- | ---: | --- |
| Operator | 2,100,000,000,000 AJOP | 5% initially transferable after issuance |
| Team | 2,100,000,000,000 AJOP | 5% initially in a vault, releasable when paid distribution is complete |
| Purchases | 37,800,000,000,000 AJOP | 90% progressively minted through purchases |
| Absolute maximum | 42,000,000,000,000 AJOP | Designed contract cap |

The design rate is 100 AJOP per USDC. Public purchases allocate USDC 50% to the retained treasury, 25% to liquidity and 25% to the governance-controlled budget. The proposed DAO purchase route would allocate 100% to treasury. The current public sale code has no separate route for DAO purchases. The retained portion has no withdrawal path in the designed vault.

## Governance and liquidity

The design specifies seven days of voting, two days of execution delay and a 1% quorum. Budget governance uses AJOP committed for 365 days without staking rewards. Each disbursement requires sufficient voting capacity under the contract.

The liquidity manager needs separately supplied AJOP inventory to pair with USDC. The operator's transferable allocation could contribute through an authorized transfer. The team vault remains locked. If inventory is insufficient or price prevents a contribution within the limits, USDC remains queued for retry. A market or resale price is not guaranteed.

## Valuation and risks

The team reported USD 240,000 as market capitalization. Corroborated market price and circulating supply are unavailable to verify that figure. At the design rate of 0.01 USDC per AJOP, the maximum implies a theoretical fully diluted valuation of 420,000,000,000 USDC. This is not observed market capitalization or received capital. The difference between these references needs clarification before financial figures are presented to third parties.

Contracts may contain errors and liquidity may be insufficient. Prices can change and onchain transactions can be irreversible. Network availability, custody and legal conditions require monitoring. The coordinator deployment does not establish an open sale or an exchange listing.

## Sources

- [Operating status](launch/production-operation-status-2026-12-20.md)
- [Progressive token](../src/tokens/AjolopesoProgressive.sol)
- [Coordinator](../src/launch/AjopProgressiveLaunchCoordinator.sol)
- [Liquidity manager](../src/launch/AjopLiquidityManager.sol)
- [Economic scenario](launch/ajop-progressive-economic-scenario-2026-12-20.md)
