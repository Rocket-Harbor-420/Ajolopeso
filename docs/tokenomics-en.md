# AJOP · economic transparency and production status

[Versión en español](tokenomics-es.md) · [Operating mandate](operations/operating-role.en.md)

Updated 22 December 2026. Ajolopeso was created by José Roberto de la Vega Arvizu. This page describes the contracts and the dated observation below. It is not a sale offer.

## Base contracts

The [AJOP token](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B#code) and [direct coordinator](https://basescan.org/address/0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D#code) are deployed on Base Mainnet, chain 8453. The previous coordinator retains its address and history and is distinct from the token.

The [finalized read](launch/ajop-base-components-finalized-20261222.json) at block 73698373 records the [sale](https://basescan.org/address/0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6#code) as enabled, a rate of 100 AJOP per USDC and zero USDC received at that block. Initial issuance was 4,200,000,000,000 AJOP. See [source verification](launch/ajop-basescan-linked-verification-20261222.md) and [deployment evidence](launch/ajop-direct-base-deployment-20261222.json) for identifiers and evidence limitations.

## Supply and distribution

| Destination | Maximum amount | Condition |
| --- | ---: | --- |
| Operator | 2,100,000,000,000 AJOP | 5% initially transferable |
| Team | 2,100,000,000,000 AJOP | 5% in a [vault](https://basescan.org/address/0xE84F33B2265f39912516Cc2B7ac8bc73bf70B096#code), releasable when maximum supply is reached |
| Purchases | 37,800,000,000,000 AJOP | 90% for progressive issuance through purchases |
| Absolute maximum | 42,000,000,000,000 AJOP | Contract cap |

## USDC proceeds

The [proceeds contract](https://basescan.org/address/0xB368Ea934086E781140d2b6Fc5B8bFD6283A021F#code) retains 50% of received USDC without a withdrawal function, transfers 25% to the team recipient and 25% to the [project budget vault](https://basescan.org/address/0xda8D8a4E3E2420684488E5560C460aCbc6Edc263#code). The direct coordinator does not contribute USDC or AJOP to a liquidity pool. The deployed code has no separate DAO purchase route that sends 100% to treasury.

## Budget governance

The vault specifies seven days of voting, a two-day delay and a 1% quorum of total supply at the reference block. Voting uses delegated power recorded before the proposal. Participants can lock AJOP for a proposal for 365 days from their last deposit, without staking rewards. The required lock is four times the requested amount converted to AJOP at the design rate. Execution requires sufficient funds, votes and locked tokens under the contract rules.

## Valuation and risks

The team communicated USD 240,000 as a market-cap estimate. Market price and circulating supply have not corroborated it. At the design rate of 0.01 USDC per AJOP, maximum supply implies a theoretical fully diluted valuation of 420,000,000,000 USDC. The design rate does not establish a market price or received capital.

Contracts may contain errors. Liquidity, resale price, legal classification and exchange acceptance require independent verification. On-chain transactions may be irreversible.

## Code and evidence

- [Direct proceeds](../src/launch/AjopDirectProceedsVault.sol)
- [Coordinator](../src/launch/AjopDirectLaunchCoordinator.sol)
- [Budget governance](../src/launch/AjopStakedBudgetVault.sol)
- [Progressive token](../src/tokens/AjolopesoProgressive.sol)
