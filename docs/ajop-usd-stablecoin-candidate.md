# AJOP single USD stablecoin candidate

This candidate reflects the operator's preference to accept only a USD-referenced stablecoin. The operator has not yet selected a specific token, network or AJOP price. USDC was recommended as an option, subject to approval and verification of its native contract on the selected chain.

## Supply and payment

The fixed maximum is 42,000,000,000,000 AJOP. At construction, 5% is allocated to the operator and 95% is held by the contract for purchases. No further minting is exposed. The constructor takes one payment-token address, a fixed price in that token's smallest units per lot, and the lot size in AJOP base units. This supports prices below one payment-token micro-unit per whole AJOP. Quotes round up to the next payment-token base unit. Native ETH is not accepted. The contract starts paused and the owner can pause or unpause purchases. The treasury receives the payment and its balance increase is checked before AJOP is delivered.

## Decisions before any deployment

Confirm the network and canonical stablecoin contract, its decimals and price, the operator and treasury addresses, and ownership recovery. A USD-referenced stablecoin can deviate from its target and may have issuer controls. Fixed prices and rounding require review. This candidate has no sale-end or unsold-inventory recovery function. No launch, sale, deployment, or listing is authorized by the existence of this proposal.

## Verification

Run `node scripts/test-ajop-usd-stablecoin-distribution-local.mjs` with repository dependencies and Ganache 7.9.2 installed. If Ganache is installed separately, set `AJOP_GANACHE_MODULE` to its module path. Tests start an ephemeral loopback chain with a mock payment token. The local run passed four tests including the parent test, covering supply, allocation, initial pause, payment and delivery, sub-micro-unit pricing by lot, rounding, invalid input, native ETH rejection and unauthorized controls. No production token or public network was used.

The earlier multi-asset proposal in PR #22 remains a separate historical draft and includes ETH. Review this candidate against the latest operator preference before selecting a production design.
