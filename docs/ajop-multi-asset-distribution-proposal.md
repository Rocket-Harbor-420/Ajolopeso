# AJOP multi-asset distribution candidate

This is an unlaunched proposal for review. It does not authorize a sale or deployment.

## Operator decisions

The absolute cap is 42,000,000,000,000 AJOP. The constructor issues 5% (2,100,000,000,000 AJOP) to the operator address and holds 95% (39,900,000,000,000 AJOP) in the contract for purchases. There is no subsequent mint function. The operator selected USDT, USDC and DAI/USDS; this proposal supports both DAI and USDS as separate ERC-20 contracts. ETH remains an additional payment option.

## Design

The constructor takes four distinct token addresses and their fixed prices in each token's smallest units per whole AJOP. The ETH price is in wei per whole AJOP. Prices, chain, canonical token addresses, treasury and ownership must be independently verified and approved before use. The contract starts paused. Only its owner can unpause or pause purchases. Payment is sent to the fixed treasury, with the ERC-20 balance increase checked before delivery. ETH payments must match the quote exactly. Purchases emit events and cannot exceed remaining inventory.

Fixed prices can diverge from market prices or from each other. Stablecoins can depeg or be frozen. Review pricing, token behavior and legal obligations before enabling sales. The proposal has no sale-end or unsold-inventory recovery function. Decide how to handle unsold inventory before production. Ownership is a single address and should be assessed for operational recovery. This is a candidate, not an independent security audit.

## Local verification

Run `node scripts/test-ajop-multi-asset-distribution-local.mjs` from the repository root with dependencies installed and Ganache 7.9.2 available as `ganache`, or set `AJOP_GANACHE_MODULE` to its installed module path. The script starts its own ephemeral loopback chain and uses mock tokens with 6 and 18 decimals. It exercises allocation, initial pause, four payments, ETH, rounding, unsupported assets, insufficient payment limits, inventory and unauthorized controls, and duplicate-address rejection. No public network or production keys are used.

The local run passed five tests including the parent test. No production contract, sale, price or exchange listing is established by these checks.
