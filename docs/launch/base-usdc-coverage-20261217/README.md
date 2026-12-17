# Base USDC incoming coverage · 2026-12-17

Two public RPC providers were queried for finalized native USDC Transfer events to the operator address from block 71503711 through 71528830, inclusive. PublicNode and Tenderly agreed after retrying four incomplete 100-block batches. No incoming transfers were observed in this interval. No external revenue was recognized.

The original partial response and the successful retries are retained alongside the second complete response. coverage.json records SHA-256 hashes of the UTF-8 evidence files. Run `node scripts/verify-base-usdc-coverage-20261217.mjs` to check hashes and interval coverage. The verifier is specific to this zero-transfer observation.

This interval does not cover other assets, networks or blocks. A transfer alone cannot prove external revenue. Match any future transfer to the counterparty, invoice, costs and restrictions before recording income.

The original read-only queries used `scripts/scan-base-usdc-incoming.mjs` with BASE_MAINNET_RPC_URL=https://base-rpc.publicnode.com and BASE_MAINNET_RPC_FALLBACK_URL=https://base.gateway.tenderly.co. The primary ranges and retries are identified in the evidence files. Public endpoints may impose limits.
