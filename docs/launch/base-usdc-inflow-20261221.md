# Base USDC incoming reconciliation · 21 December 2026

The [evidence](base-usdc-inflow-20261221.json) covers finalized blocks 71528831–73108962, immediately after the [previous coverage](base-usdc-coverage-20261217/README.md). It records 32 contiguous ranges, zero incoming native USDC transfers to the operator address, and zero matching incoming transfers in the Blockscout index. The two RPCs and Blockscout agreed on the anchor hash. The log scan used PublicNode, with 1RPC as a second anchor provider. A USDC log query without the recipient filter served as a positive control.

The scan does not establish revenue from other assets or networks. An incoming transfer would require separate attribution to a legitimate external counterparty and agreement before recording project income. No funds were signed or moved.

To repeat the read-only scan with current finalized heads, run `powershell -File docs/launch/scan-base-usdc-incoming-20261221.ps1 -OutputPath <new-file.json>`. Public RPC range, rate and archive limits may change. The script stops on an RPC error or anchor disagreement. Review any nonzero transfer against the underlying receipt and counterpart records.
