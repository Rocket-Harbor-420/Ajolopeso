# Base USDC incoming reconciliation · 21 December 2026

The [evidence](base-usdc-inflow-20261221.json) covers finalized blocks 71528831–73108962, immediately after the [previous coverage](base-usdc-coverage-20261217/README.md). It records 32 contiguous ranges, zero incoming native USDC transfers to the operator address, and zero matching incoming transfers in the Blockscout index. The two RPCs and Blockscout agreed on the anchor hash. The log scan used PublicNode, with 1RPC as a second anchor provider. A USDC log query without the recipient filter served as a positive control.

The scan does not establish revenue from other assets or networks. An incoming transfer would require separate attribution to a legitimate external counterparty and agreement before recording project income. No funds were signed or moved.

To repeat the read-only scan with current finalized heads, run `powershell -File docs/launch/scan-base-usdc-incoming-20261221.ps1 -OutputPath <new-file.json>`. Public RPC range, rate and archive limits may change. The script stops on an RPC error or anchor disagreement. Review any nonzero transfer against the underlying receipt and counterpart records.


## Incremental follow-up · 21 December 2026

The [incremental evidence](base-usdc-inflow-incremental-20261221.json) covers finalized blocks 73108963–73137799. PublicNode returned no incoming native USDC transfers, dRPC agreed on the finalized anchor, and Blockscout returned no matching incoming transfers and verified the anchor. The log scan uses one RPC. This does not establish the absence of other assets, networks or payments after the end block.

The scanner accepts `-FromBlock` and `-ToBlock` for bounded follow-up scans. Omit `-ToBlock` to use the lower of the two finalized heads. If Blockscout has not indexed the anchor, the script saves partial evidence and exits with an error. Check `complete`, `indexerAnchorVerified` and `indexerAgreement` before treating the result as complete. A disagreement requires investigation.

```powershell
./docs/launch/scan-base-usdc-incoming-20261221.ps1 -FromBlock 73137800 -OutputPath ./base-usdc-next.json
```

Public RPC and indexer availability can vary. No transfer is recognized as revenue without separate attribution.