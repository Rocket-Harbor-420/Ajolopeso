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
