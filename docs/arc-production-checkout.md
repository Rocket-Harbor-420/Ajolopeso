# Arc production checkout

The Node API can optionally reconcile direct native USDC transfers on Arc mainnet (chain ID 5042). This is a payment-verification path. It does not mint AJOP, bridge funds, or enable arbitrary stablecoins. The default production network remains Base.

## Configuration

Keep `PAYMENT_MODE=production`, `PRODUCTION_PAYMENTS_ENABLED=true`, and `PAYMENTS_PAUSED=true` during review. To enable Arc in an independently controlled deployment, set `ARC_PRODUCTION_PAYMENTS_ENABLED=true` and provide `ARC_MAINNET_RPC_URL` and `ARC_MAINNET_RPC_FALLBACK_URL` as distinct HTTPS providers. Both may be supplied through the corresponding `_FILE` environment variables. Base RPC configuration and `MIN_CONFIRMATIONS` remain required. Do not commit credentials. The default Docker Compose file does not expose Arc settings; configure them through a reviewed deployment override and secret mounts.

Provision an Arc merchant explicitly with native USDC, six decimals, the approved recipient and allowed origins. Orders require an expected payer. The customer must select Arc in their wallet and have native gas. Review the two RPCs, recipient, token, monitoring, pause procedure, and chain-specific fee behavior before unpausing. A synthetic test is not evidence of a settled mainnet payment.

## Verification and limits

The automated flow checks exact direct transfer calldata, receipt, matching transfer event, expected payer, confirmation depth and duplicate claims. For Arc, the ERC-20 event must also match exactly one canonical system transfer after converting six-decimal amounts to eighteen decimals. The two streams describe the same movement and must never be added together.

The public third-party receipt `0x387a007076b6263d993ca60b17fc4d694e6ba7294a9ac687a1adc17fe845c176` showed both matching streams on two RPCs. It was a contract interaction, so it does not establish that the direct-transfer checkout completed a real payment. Rehearse in a controlled environment and independently confirm an authorized real payment before declaring production acceptance. The public Sites deployment does not automatically receive these changes. Cross-chain settlement, minting and refunds require separate design and review.
