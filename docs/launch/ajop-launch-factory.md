# Historical factory guide

The current candidate changes the factory ABI and replaces direct treasury transfers with a permanent treasury, automatic liquidity and a voting-controlled budget. Follow [the current candidate guide](ajop-proceeds-governance-candidate-2026-12-17.md) for its prerequisites. Prior deployment reviews and calldata are obsolete.

# AJOP launch factory

The Base launch factory creates a fixed-supply AJOP token, a native-USDC sale
and a milestone vault in one transaction. The factory accepts one successful
launch from its immutable operator. A failed launch reverts the entire
transaction. The factory transfers sale inventory and the 30% milestone
allocation before returning. The developer share is placed in its vesting
contract at mint.

## Decisions and inputs

The operator must supply the exact total supply, developer share and address,
sale treasury and owner, unsold inventory recipient, sale window, tier amounts
and rates, three milestone thresholds and beneficiaries, and all remaining
allocations. No economic values are selected by the factory. Supply must be
divisible by 10,000 base units. The sum of the developer share, 30% vault,
sale inventory and remaining allocations must equal the full supply.

AJOP uses 18 decimals. Supply, tier caps, thresholds and allocation amounts
are decimal strings in base units. Tier rates are whole AJOP per USDC.
Sale times are Unix seconds. The approved `developerUnlockAt` is `1798783200`,
corresponding to 2027-01-01 00:00 in Mexico City (06:00 UTC). The factory and
preparation script reject any other timestamp. No developer tokens can be
released before that date or before launch. At the unlock date, the releasable
amount reflects time elapsed since launch. The remaining share vests linearly
until three years after launch. If launch occurs after the unlock date, linear
vesting starts at launch without an additional cliff.

The sale counts completed on-chain purchases in `totalSold`. External
refunds and purchases funded by the project are not identified or deducted.
Confirm that this definition and the milestone denominator match the
operator's intended policy before using the factory. The sale transfers USDC
directly to its fixed treasury and does not implement refunds.

## Prepare public transaction data

Install dependencies and run `npm run compile:ajop-launch`. This writes the
factory artifact under `out-solcjs/ajop-launch/` and checks EVM bytecode size
limits. Create a local JSON file with the following fields. Replace every
placeholder with approved public values. The empty arrays and nulls are
deliberately invalid.

```json
{
  "operator": null,
  "factoryAddress": null,
  "launch": {
    "supply": null,
    "developer": null,
    "developerShareBps": null,
    "developerUnlockAt": "1798783200",
    "treasury": null,
    "saleOwner": null,
    "unsoldRecipient": null,
    "saleStartsAt": null,
    "saleEndsAt": null,
    "tierCaps": [],
    "ajopPerUsdc": [],
    "milestoneThresholds": [],
    "milestoneBeneficiaries": [],
    "otherAllocations": []
  }
}
```

Each entry in `otherAllocations` has a public `recipient` and an `amount`.
Run `node scripts/prepare-ajop-launch.mjs path/to/public-launch.json`.
The output contains unsigned factory creation data and unsigned launch
calldata. No RPC, key, signature or broadcast is used. The launch target
remains null until a factory address is supplied. Treat the output as
transaction data and check it against the approved configuration before
signing.

For a read-only estimate of the factory deployment, set
`BASE_MAINNET_RPC_URL` in the process environment and run
`node scripts/estimate-ajop-factory-deploy.mjs --operator ADDRESS --deployer ADDRESS`.
The quote includes buffered execution gas, an L1 data fee upper bound and
the operator fee. It expires after five minutes. It covers the factory
deployment only. The launch call creates the token, vesting, sale and vault
and requires its own estimate after the factory and approved inputs exist.

For a stronger read-only review, set `BASE_MAINNET_RPC_URL` and
`BASE_MAINNET_RPC_FALLBACK_URL` to independent HTTPS origins and run
`node scripts/review-ajop-factory-deployment.mjs --operator ADDRESS --deployer ADDRESS`.
The review recompiles the source, checks the exact runtime including the operator
immutable against both RPCs, and checks the pending nonce, predicted address,
balance and gas. It never signs or broadcasts. The predicted address is not a
deployment. The role addresses and fee ceiling still require operator approval.

## Deployment sequence

1. Verify Base chain ID 8453, the operator address, all allocations and the
   exact compiled artifact. Confirm the operator can recover control of the
   operator, sale owner and treasury addresses.
2. Estimate the factory deployment and launch transaction costs with the
   approved configuration. Obtain the operator's authorization for the
   actual transactions and fees.
3. Deploy the factory with the operator address as constructor argument.
   Verify its code and immutable operator on Base. Put the confirmed
   factory address in the public configuration and prepare the launch call
   again.
4. Submit the launch call from the operator. Verify the receipt and
   `LaunchCreated` event, token supply, developer vesting, sale inventory,
   vault balance, beneficiaries and thresholds. The sale opens only at
   the configured future time.
5. Observe the sale and reconcile actual treasury receipts. A published
   factory or a successful test does not establish a live sale.

The factory has no recovery function for tokens sent to it outside the
launch. The vault has no beneficiary-change or administrative withdrawal
function. Choose recoverable destination addresses carefully. The public CI
tests use local test assets and never broadcast transactions.
