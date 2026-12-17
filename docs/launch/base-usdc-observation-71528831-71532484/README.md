# Base USDC observation · 17 December 2026

PublicNode and Tenderly agreed on zero native USDC transfers to the operator
address in finalized Base blocks 71528831–71532484 inclusive. Both providers
reported complete coverage. The read-only query was observed at
2026-12-17T09:01:03.832Z.

`observation.json` SHA-256 is
`0538a37e5d2ec24c46ef3f5d1b92b5c110a47ffbcd99379aac6c8752f1b5266e`.
This observation covers only the specified token, address, network and blocks.
It establishes no external revenue. Other assets and networks are outside scope.

The query can be repeated with `scripts/scan-base-usdc-incoming.mjs` and two
distinct Base RPC URLs in `BASE_MAINNET_RPC_URL` and
`BASE_MAINNET_RPC_FALLBACK_URL`. Reconcile any transfer with its source and
commercial evidence before recognizing income.
