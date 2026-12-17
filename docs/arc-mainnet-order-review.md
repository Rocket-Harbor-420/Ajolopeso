# Arc Mainnet order receipt review

The SDK exposes `@ajolopeso/pay-widget-prototype/arc-mainnet-order-review`.
Pass an order ID, transaction hash, expected payer, recipient, and positive
USDC amount in six-decimal atomic units, along with two distinct HTTPS RPC
origins. The reviewer checks chain ID 5042, canonicality, finality, matching
system transfer events, exact amount and both addresses. It ignores the mirrored
ERC-20 event and rejects ambiguous matches. Provider disagreement and RPC errors
produce an inconclusive result. A match always has `credited: false`.

~~~js
import { reviewArcMainnetOrder } from '@ajolopeso/pay-widget-prototype/arc-mainnet-order-review';
const result = await reviewArcMainnetOrder(order, { rpcUrls: [primary, fallback] });
~~~

Run `node scripts/demo-arc-mainnet-order-review.mjs` for a public third-party
receipt example. Its dated result is in
`docs/arc-mainnet-order-review-evidence-2026-12-17.json`. The sample does not
represent an Ajolopeso payment or revenue.

This SDK review does not establish an authenticated merchant order, payer
consent, exclusive receipt ownership, or settlement in the application database.
Before commercial activation, integrate authenticated orders and atomic
receipt deduplication with the merchant ledger, define retries and exceptions,
and verify an authorized real payment and recovery. No signing, transfer,
minting, or automatic credit is performed by this module.
