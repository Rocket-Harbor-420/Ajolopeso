# AJOP distribution candidate — USDC and USDT

The operator confirmed USDC and USDT as the only purchase assets, at 100 AJOP per nominal stablecoin unit. This is a fixed token-denominated quote. It assumes a USD reference for communication and does not verify a dollar price or guarantee a market price.

## Supply and payment

The fixed maximum is 42,000,000,000,000 AJOP. At construction, 5% (2,100,000,000,000 AJOP) goes to the operator and 95% (39,900,000,000,000 AJOP) is held by the contract for purchases. No further minting is exposed. The constructor takes separate USDC and USDT addresses on the selected network and reads their decimals. Quotes round up to the next payment-token base unit. Native ETH is not accepted. The contract starts paused. The owner can pause or unpause purchases. The treasury receives payment directly and its balance increase is checked before AJOP is delivered.

At the nominal reference, one AJOP costs 0.01 stablecoin units. Multiplying that reference by the maximum supply gives a theoretical fully diluted valuation of USD 420 billion if the assets remain at parity. Selling the entire 95% inventory at that rate would require 399 billion stablecoin units in gross purchases. Neither figure is realized revenue, market capitalization, liquidity or a guarantee of demand.

## Decisions before deployment

Confirm the network and independently verify its canonical USDC and USDT contract addresses, decimals, operator and treasury addresses, ownership recovery and launch conditions. Stablecoins may deviate from their target and issuers may impose controls. There is no price oracle, sale-end or unsold-inventory recovery function in this candidate. Review those limitations before any deployment. No launch, sale, deployment or listing is established by this proposal.

## Verification

Run `node scripts/test-ajop-usd-stablecoin-distribution-local.mjs` with repository dependencies and Ganache 7.9.2 installed. If Ganache is installed separately, set `AJOP_GANACHE_MODULE` to its module path. The tests start an ephemeral loopback chain with two mock payment tokens of different decimals. They cover supply, allocation, initial pause, both payment paths, delivery, rounding, invalid inputs, native ETH rejection and unauthorized controls. No production token or public network is used.

The earlier multi-asset proposal in PR #22 remains a separate historical draft and includes ETH. This candidate supersedes its payment choices for review.

## Deployment cost estimate

Run `node scripts/estimate-ajop-usd-stablecoin-deployment.mjs` with the same local dependencies. The isolated Ganache deployment, using Solidity 0.8.37, Shanghai and optimizer runs 200, consumed 1,300,274 gas. At illustrative prices of 1, 10 and 30 gwei, that is 0.001300274, 0.013002740 and 0.039008220 ETH respectively. These are scenario estimates for deployment only. Actual network conditions, compiler settings and constructor arguments may change the cost. Unpausing, user transactions, liquidity, infrastructure, legal and operating costs are excluded. No production transaction was sent.

For a read-only Ethereum mainnet scenario, set `AJOP_READONLY_ETHEREUM_RPC` to a trusted mainnet RPC and run `node scripts/estimate-ajop-ethereum-readonly.mjs`. It verifies chain ID, reads code and decimals for the issuer-published USDC and USDT addresses, then requests `eth_estimateGas` for the candidate creation with synthetic recipients. It never signs or broadcasts. At block 26648898, both tokens returned 6 decimals and the estimate was 1,323,018 gas. The RPC gas price was 60,064,207 wei, implying approximately 0.000079466027016726 ETH for creation at that price. This is a single observation, not a fee quote or authorization to deploy. Ethereum is an evaluation scenario pending operator approval.

## Unsigned review package

`node scripts/build-ajop-ethereum-review-package.mjs` creates an unsigned creation payload and a manifest in `AJOP_REVIEW_OUTPUT`. Set `AJOP_REVIEW_OPERATOR`, `AJOP_REVIEW_TREASURY` and `AJOP_REVIEW_OWNER` to the public addresses to review. The script does not contact a network or use a wallet. It refuses to overwrite existing files. The network and roles are proposals until approved. Reusing one address for all roles creates a single point of failure.

To replay the payload on an isolated local chain, set `AJOP_REVIEW_PACKAGE` to the output directory and run `node scripts/test-ajop-review-package-local.mjs` with Ganache installed. The test installs mock payment code on the local chain, deploys the supplied creation data locally, and checks the ownership, treasury, allocation, pause state and quotes. The mainnet chain ID in the review file is never used for a network connection. No signing material, fee, nonce or broadcast is generated.
