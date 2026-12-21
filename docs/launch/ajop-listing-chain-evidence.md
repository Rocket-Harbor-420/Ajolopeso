# AJOP · listing evidence export

The exporter reads two Base RPCs at a shared finalized block. It reports coordinator-only state until the launch creates the token and its components. It never signs or broadcasts transactions.

Set `BASE_MAINNET_RPC_URL` and `BASE_MAINNET_RPC_FALLBACK_URL` to distinct HTTPS RPC origins, then run

```sh
node scripts/export-ajop-listing-evidence.mjs
```

After launch, supply the coordinator address and the actual launch transaction hash to verify the successful finalized `Launched` event and its component addresses.

```sh
node scripts/export-ajop-listing-evidence.mjs <coordinator-address> <launch-transaction-hash>
```

The output records the block hash, observed token metadata, maximum and total supply, component addresses and runtime hashes. `sourceMatch` remains `not_checked` because an observed hash alone does not establish a source match. Use the deployment verifier and [production monitor](../../scripts/monitor-ajop-progressive.mjs) with independently verified expected hashes and roles before submitting an application. The exporter leaves circulating supply and market capitalization empty until separately supported by market evidence.

Run `node --test scripts/export-ajop-listing-evidence.test.mjs` for the simulated prelaunch, launch receipt and rejection cases.

## December 21 verification

The [03:23 UTC snapshot](ajop-listing-chain-snapshot-20261221-032326.json) and [fresh compilation verification](ajop-coordinator-runtime-verified-20261221.json) agree on finalized block 73158739, its hash and the coordinator runtime hash. Two Base RPCs returned zero addresses for token, sale, liquidity, budget and proceeds at that block. The compiler verification independently checked creation input, receipt and immutable roles. The exporter itself retains `sourceMatch: not_checked` because it does not compile code.

This evidence supports the coordinator deployment only. A listing application still needs the selected final token design, any launch transaction and platform-specific requirements. No market capitalization, circulating supply or exchange listing is established by these checks.
