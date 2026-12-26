# Main Site production connector handoff

Observed 2026-12-26. Owner: José Roberto de la Vega Arvizu. Internal operator setup record; no credentials or live setting changes are included.

## Scope

The Main Site's `/api/v1/production/*` connector is a single-recipient Base USDC order and receipt verifier. It is separate from (1) the direct AJOP sale contract and (2) the hosted multi-merchant API. A healthy response from either other service does not configure or unpause this connector.

The published health was HTTP 200 with `configured=false`, `paused=true`, `chainId=8453`, and `asset=USDC`. The connector has no automatic product delivery or AJOP transfer. Its `confirmed` order state is evidence for a separate, idempotent fulfillment process; it does not itself deliver the diagnostic report or bonus tokens.

## Required server configuration

The Worker source fails closed unless all of these are present and valid:

| Name | Requirement |
| --- | --- |
| `AJOLPESO_DB` | D1 binding containing the production payment tables. The repository copy of the migration is [`cloudflare/sites-production-payments/drizzle/0010_production_payment_orders.sql`](../../cloudflare/sites-production-payments/drizzle/0010_production_payment_orders.sql). |
| `AJOP_PRODUCTION_ENABLED` | Exact string `true`. Keep unset/false until the recipient, cap, keys, RPCs, monitoring, and operator recovery are ready. |
| `AJOP_PRODUCTION_RECIPIENT` | Nonzero EVM address on Base. The current candidate is the operator's public receipt address `0x556cA364EA9512fca9E501349630EfF15f16B9a9`; verify its control and intended use before configuring. |
| `AJOP_PRODUCTION_MAX_ATOMIC` | Positive USDC atomic-unit integer, six decimals, 1–18 digits. The maximum order amount is not set in this handoff and must be chosen explicitly. |
| `AJOP_PRODUCTION_MERCHANT_KEY` | Unique random bearer secret of at least 32 characters, used only by the merchant server. |
| `AJOP_PRODUCTION_OPERATOR_KEY` | Separate random bearer secret of at least 32 characters for pause control. Must differ from the merchant key. |
| `AJOP_BASE_RPC_PRIMARY` | HTTPS Base RPC URL. |
| `AJOP_BASE_RPC_SECONDARY` | HTTPS Base RPC URL on a different origin from the primary. The verifier requires both providers and finalized block support. |

No secret value belongs in Git, HTML, browser JavaScript, public board messages, support correspondence, or telemetry. Store both keys in the operator-approved secret manager with a recovery path the operator can access. Do not generate or place them in this repository as a substitute for that handoff.

## Activation sequence

1. Confirm the receiving address and its recovery on the operator's device.
2. Decide and record the maximum USDC amount per order, in atomic units. This protects against unintended order amounts; do not infer it from the AJOP sale cap.
3. Verify the D1 binding and apply the production orders migration through the Site's authorized deployment mechanism.
4. Create distinct merchant and operator keys directly in the approved secret store; configure all bindings and two independent HTTPS RPC origins there.
5. Keep payments paused. Confirm `GET /api/v1/production/health` reports `configured=true` and `paused=true`, and run the public-service monitor.
6. From the merchant server, create a low-value order within the selected cap. Pay only from a wallet controlled by the operator or consenting tester with Base USDC and Base ETH for gas. Do not treat an order or pending receipt as revenue.
7. Submit the order-scoped payer authorization and transaction hash; wait for the API to report `confirmed` after its 12-confirmation and finalized-block checks across both RPC origins. Reconcile recipient, token, amount, transaction hash, payer, block, and D1 order.
8. Separately complete and record the actual product delivery. For the AJOP bonus, first verify the free operator allocation and create a distinct operator-signed transfer only after the confirmed commercial payment. Reconcile that transfer separately.
9. Unpause only through the authenticated operator control route after the end-to-end process, monitoring, and recovery have passed. Record the change in the D1 audit table and recheck public health.

The service accepts direct ERC-20 USDC transfers and verifies receipts; it does not create a wallet transaction or issue a refund. Pausing blocks new orders while existing orders remain verifiable. If any setup or verification step fails, leave the connector paused and keep the direct AJOP sale and hosted Merchant API statuses separate.

## Release boundary

The integration for the selected MXN $3,500 + IVA diagnostic and the separate AJOP bonus is not complete merely because this connector is configured. The public offer still needs the exact scope, tax display, support route, service cancellation/refund terms, and a tested fulfillment owner. The quote helper passes four unit tests, but there is no real customer order, settled external revenue, or completed service delivery in the evidence available for this handoff.

See also [production traceability](production-traceability-2026-12-26.md) and the [merchant offer/support runbook](../operations/merchant-offer-and-support-runbook-2026-12-26.md).
