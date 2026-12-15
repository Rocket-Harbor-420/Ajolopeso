# AJOP sale milestone vault

The candidate `AjopSaleMilestoneVault` holds 30% of a fixed token supply in
three equal tranches. Each tranche can be released only to its configured
beneficiary after the linked Base sale reaches its configured threshold.
Amounts and thresholds use AJOP base units. The supply must be divisible by
100 in base units so each tranche is exactly 10% of the total.

The linked `BaseUsdcAjopSale` increments `totalSold` only in successful
transactions that transfer native Base USDC to its fixed treasury and deliver
AJOP to the buyer. The vault checks that the sale points to the same token.
Release is permissionless and always sends to the fixed beneficiary. The
vault must hold all remaining tranches before any release. A changed total
supply blocks release.

## Decisions before deployment

- Confirm the exact total supply and all allocations, including the 30% vault
  and the developer vesting share. The sum must equal the full supply.
- Confirm each beneficiary and each threshold in base units. A proposed
  10%/25%/40% schedule needs an explicit denominator and approval.
- Confirm how external refunds and project-funded purchases are treated.
  The current sale counter includes every successful on-chain purchase and
  cannot subtract off-chain refunds or identify independent buyers.
- Confirm sale rates, inventory, opening and closing times, treasury, owner,
  unsold inventory destination and the operator's recovery controls.
- Verify the exact token and sale bytecode and addresses before linking the
  vault. Deploy the sale with a future opening time, deploy and fund the
  vault, fund sale inventory, and verify all balances and roles before opening.
  The launch factory described in [the launch guide](ajop-launch-factory.md)
  creates and funds the token, sale and vault atomically when called with
  approved parameters.

There is no administrative withdrawal or beneficiary change in the vault.
Tokens sent to it accidentally can remain locked. No contract or sale is
activated by this source or by the CI workflow.

## Local verification

Install dependencies with `npm ci` and run
`forge test --match-path test/AjopSaleMilestoneVault.t.sol -vv`.
The test uses local test tokens to exercise the real sale and vault code.
The public workflow also runs the sale and invoice-router suites. These
checks do not establish a live mainnet deployment or funded sale.
