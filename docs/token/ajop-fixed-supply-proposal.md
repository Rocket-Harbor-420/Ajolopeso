# AJOP fixed-supply token — public proposal

**Status:** design candidate for discussion; not approved or deployed.

This proposal records a fixed-supply, freely transferable AJOP token candidate so the source is available in the project repository. It is distinct from the reserve-and-redemption design elsewhere in the repository. No external audit is a pre-deployment requirement; source and transactions can be reviewed publicly after a deployment decision.

## What this candidate does

- Mints a fixed amount once, at deployment. It has no later mint function.
- Assigns a configurable share to the developer's vesting contract. That allocation has a one-year cliff and vests linearly over three years.
- Sends the remaining supply to the exact recipient/amount allocations supplied at deployment.
- The deploy script accepts Base or Polygon and checks that the supplied operator/deployer matches the configured operator address. It also requires an explicit acknowledgement string.

## What it does not do

- It does not run a public sale or accept USDC.
- It does not promise a reserve, redemption, peg, yield, buyback, market price, or liquidity.
- It does not implement the proposed milestone bucket, staking/rewards, or sale-price tiers.
- It does not select a total supply, developer percentage, beneficiary addresses, chain, or sale terms.
- It does not prove that the code is ready for production or authorize a production transaction.

## Decisions still required

Before using this candidate, the operator must approve a single supply and a complete 100% allocation table, verify every recipient and role, settle the developer allocation and vesting, and choose the production network and public sale/distribution terms. The deployment parameters must match the selected design. Do not infer that previously discussed 50/30/10/5/5 shares or a 5% developer allocation have been approved.

The deployed contract, once authorized, should be verified on its explorer with the exact source, compiler settings, constructor parameters, roles, and transaction link. Community review can then happen against the actual deployment. This proposal branch has not been compiled or tested in this repository checkout during this change, and no deployment or asset transfer occurred.
