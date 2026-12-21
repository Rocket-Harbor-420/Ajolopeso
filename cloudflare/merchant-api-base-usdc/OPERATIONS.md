# Ajolopeso Merchant API 0.8

The commercial route uses native USDC on Base Mainnet (chain ID 8453). A direct
ERC-20 transfer goes to the merchant recipient. There is no AJOP issuance,
custody contract, token approval or automatic refund transfer in this flow.

## RPC availability

Configure `BASE_MAINNET_RPC_URL` and `BASE_MAINNET_RPC_FALLBACK_URL` with
independent HTTPS providers. An optional `BASE_MAINNET_RPC_SECOND_FALLBACK_URL`
allows the service to select two healthy providers out of three. Each URL must
have a distinct origin. Different origins alone do not establish independence.
The operator must review provider ownership, limits and cost before configuring
an additional endpoint. Keep credential-bearing URLs in the deployment secret
store and out of source control.

Readiness requires at least two healthy endpoints. Settlement still requires
agreement on the transaction, receipt and canonical block from the selected
pair. A disagreement fails verification and requires investigation. The optional
endpoint does not open payment intake. Check `/readyz` and its diagnostics after
configuration, while intake remains paused. Revert by removing the optional
setting if needed.

## Optional invoice router

The previous schema remains compatible with direct transfers. While intake is
paused, the authenticated operations console can apply migration
`0009_invoice_router.sql` through its **Esquema de facturas** control. The
endpoint is idempotent and requires the explicit `MIGRAR FACTURAS` confirmation.
Verify `/readyz` reports `orderSchemaReady: true` before enabling the router.
Direct transfers remain the default. Router orders require `paymentMethod` set
to `base-invoice-router`, an `expectedPayer`, and a merchant recipient equal to
the router's immutable treasury. The operator must first verify the deployed
runtime and roles, then configure `BASE_INVOICE_ROUTER_ENABLED=true`,
`BASE_INVOICE_ROUTER_ADDRESS`, `BASE_INVOICE_ROUTER_TREASURY` and
`BASE_INVOICE_ROUTER_RUNTIME_SHA256` (lowercase hex without `0x`). These values
are public deployment metadata. Keep intake paused until the separate production
acceptance procedure is complete.

The create-order response includes an unsigned `managerRegistration` call.
The manager reviews and submits it separately. The buyer reloads the checkout
after registration is finalized and the contract is unpaused. The checkout
requests only the exact USDC allowance, then a separate invoice payment.
Verification requires both the router's `InvoicePaid` and the matching USDC
`Transfer` event, the pinned runtime and treasury, payer authorization and
agreement between two RPCs. The API never signs or broadcasts transactions.
Changing the pinned router configuration makes outstanding orders unavailable
until the original configuration is restored. Setting only
`BASE_INVOICE_ROUTER_ENABLED=false` stops new router payments while preserving
verification of existing payments. Preserve the pinned metadata in the deployment
record and include the new order columns in backups.

## Operator controls

- `/readyz` reports infrastructure readiness and the durable intake pause.
- `/operations` provides the authenticated operator console. Keep the bearer
  credential in the operator's secure store and enter it only into the console.
- Provision a merchant only after checking control of the receiving address.
  The API key is shown once. Store it in the operator's secure store.
- The merchant uses `/merchant` or `/v1/merchant/orders` with its own key.
  Create orders with a stable idempotency key. Share the full checkout URL only
  with the intended buyer. Its fragment contains a scoped access token.
- Checkout requires a direct transfer and a separate readable EIP-191 message
  signature from the sending EOA to associate the receipt with the order.
  Contract-wallet signatures are not supported by this verifier.
- Two independent RPC providers must agree on the transaction, receipt and
  canonical block. The block must be within the order window and finalized.
  A transaction hash can be credited only once. Late payments need manual review.
- Pause or resume intake through the authenticated operations endpoint.
  Pausing prevents new orders and checkout sends. Previously sent transactions
  still need reconciliation. A wallet transfer cannot be reversed by this API.

## Refunds

The merchant can create one full refund request for a confirmed order in the
dashboard or via `POST /v1/merchant/refunds`. This records intent only. The
merchant independently authorizes and sends a new native USDC transfer to the
original payer. The dashboard can associate its hash with the request by a
separate EIP-191 signature from the original receiving wallet. Verification
checks the exact amount, sender, recipient, order window and chain finality.
The API never signs or sends the transfer. Partial refunds are not supported.
Do not resend if the status is uncertain.

## Signed webhooks

The operator may register a merchant-owned HTTPS endpoint with
`POST /v1/operations/webhooks/register`, using an operations bearer and JSON
`{merchantId,url,secret}`. Use a unique random 32-byte base64url secret for
each endpoint, shared securely with its owner. The secret is encrypted at rest.
URLs must be trusted public DNS names. Redirects are rejected.

Only `order.confirmed` is delivered. The event ID is stable across attempts.
Verify the raw request bytes with HMAC-SHA256 over `timestamp + "." + body`,
check the timestamp window and headers, and deduplicate the event and order in
the same transaction as fulfillment. Return 2xx only after durable processing.
The existing Node webhook verifier in the project can validate this format.

Confirmation schedules an initial attempt when the runtime supports
`waitUntil`. A periodic scheduler must invoke the authenticated
`POST /v1/operations/webhooks/dispatch` endpoint for retries and recovery unless
the hosting provider has a configured cron trigger for the exported scheduled
handler. No scheduler is provisioned by this repository. Attempts use backoff
and stop after five tries. The operator can requeue a dead delivery through
`POST /v1/operations/webhooks/retry` with `{eventId,endpointId}`, or disable an
endpoint through `POST /v1/operations/webhooks/{endpointId}/disable`.
An in-flight request may finish after disabling an endpoint.

## Recovery and release

Recipient ownership verification is required for merchant orders. Keep intake
paused and apply `0015_recipient_proof.sql`, or use the authenticated
`POST /v1/operations/migrations/recipient-proof` endpoint with
`{"confirm":"MIGRAR TITULARIDAD"}`. The endpoint is idempotent. Prepare the
canonical message with `scripts/prepare-merchant-recipient-proof.mjs` in the
repository root using the registered merchant name, chain ID 8453, native USDC
address, recipient and allowed origins. Have the recipient sign the message
with its wallet. Send only `issuedAt` and `signature` to the authenticated
`POST /v1/operations/merchants/{merchantId}/verify-recipient` within 15 minutes.
This supports EOAs. Contract wallets require a separate EIP-1271 procedure.
Existing merchants remain unverified until this is done. No transfer or token
approval is requested. Verify the deployment and pause state before activation.

Apply the SQL migrations in order. Webhook tables can also be initialized by
authenticated operations. Encrypted backups include webhook configuration and
delivery state. New snapshots use a single D1 batch transaction for all table
reads. Older snapshots marked `best-effort-per-table-not-atomic` remain
non-atomic. Restore only into
an isolated database first with `scripts/restore-backup-drill.mjs`. Keep the
encryption key separately recoverable. Never commit credentials.

The authenticated backup list requests custom object metadata. A null
`encrypted` field means the metadata did not establish the format. Download
and restore in isolation to verify authenticated decryption. When `truncated`
is true, pass the returned opaque `cursor` to the same endpoint as a query
parameter to continue. The operations console provides a button for this.
The restore drill also rejects confirmed orders whose transaction claim or
confirmation event disagrees with the order. A successful local drill cannot
establish that a real payment occurred or that a future snapshot is complete.

Before commercial activation, confirm merchant control, the operator's backup
access, a real explicitly authorized minimal Base USDC payment, finality and
the merchant export. Record internal validation separately from external revenue.
Production monitoring, scheduled delivery and staffed support require explicit
operational ownership. No public token sale is enabled by this service.

## Accounting ledger

The merchant can append classifications for confirmed receipts and record costs
in USDC, ETH, MXN or USD. Amounts use atomic units with 6, 18, 2 and 2 decimals
respectively. Evidence and restriction references should be opaque non-secret
identifiers. A restricted entry requires a restriction reference. Classifications
are merchant attestations and must be reconciled against independent evidence.

The append-only history uses idempotency keys. A new receipt classification
supersedes the previous one. An expense can move from committed to paid or
cancelled without changing its amount, currency or funding bucket. Do not reuse
a paid expense ID. The report separates internal validation, unclassified
receipts, external funding, confirmed refunds, paid costs and commitments.
USDC net availability subtracts USDC-denominated costs and commitments in the
corresponding bucket only. Other currencies remain separate and require an
explicit exchange-rate policy before conversion. This is a tracking report,
not a wallet balance or a statutory accounting statement.

The report returns no totals when its 5,000-record bound is exceeded.
Backups include the accounting history. The 0007 migration is schema-only.

## Staff access

The merchant owner key can create, rotate and revoke staff API keys.
The key is returned once and only its hash is stored. Give each person a
separate key and store it securely. Viewer keys read orders, refunds, accounting
and webhook delivery metadata. Analyst keys also append accounting entries.
Operator keys also create/cancel orders and request/verify refunds. Staff keys
cannot manage staff or change the receiving address. The owner key remains
fully privileged. Disabling the merchant disables all staff access.

Staff changes have a separate audit trail included in backups. A lost key must
be revoked or rotated. Owner key rotation does not revoke existing staff keys.
The dashboard holds issued keys in memory only. There is no password-based
individual session or identity verification in this release.

## Scheduled webhook dispatch

POST /v1/automation/webhooks/dispatch accepts only a scoped credential derived
as base64url HMAC-SHA256 of the UTF-8 string ajolopeso-webhook-dispatch-v1
using the operations bearer as the HMAC key. This credential cannot administer
merchants or change payment intake. Rotate the local derived credential after
rotating the operations bearer. The endpoint only delivers previously
registered, due webhooks. A scheduler must call it while the host is online.

## Base invoice-router reconciliation

The optional router requires a running reconciliation worker before new router
orders can be created. Direct USDC orders remain independent. Deploy and verify
the router first, then set the pinned address, runtime SHA-256, treasury and
`BASE_INVOICE_ROUTER_SCAN_FROM_BLOCK` to the actual deployment block (decimal).
Apply migrations 0009 and 0010. Keep the router paused while configuring it.
Do not change the pinned address or runtime while orders remain outstanding.

Run `scripts/run-router-reconciliation.mjs` from an operator-controlled scheduler
once per minute. Set `AJOLPESO_SERVICE_ORIGIN` to the HTTPS service origin and
`AJOLPESO_ROUTER_RECONCILIATION_TOKEN` to the scoped base64url HMAC-SHA256 of
`ajolopeso-router-reconciliation-v1` using the operations bearer as the key.
Provision the derived token through the scheduler's secret store. It cannot
administer merchants or open payments. Rotate it after rotating the bearer.
The Worker scheduled handler also supports this scan where cron triggers are
actually provisioned. Use one scheduler per deployment and verify its runs.

The scanner compares two Base RPCs, reads finalized `InvoicePaid` logs in
256-block windows, verifies the exact transaction, runtime, payer, invoice,
treasury and USDC transfer, and atomically credits at most one event per call.
It persists its cursor and never sends transactions. The scheduler makes up to
two calls per tick. Throughput is limited to two events or windows per minute;
monitor backlog and capacity before increasing traffic. Historical catch-up
may require more time. A cancelled or conflicting order is flagged for review.
An unknown invoice is also flagged. No credit is made for either case.

Use authenticated `GET /v1/operations/router-reconciliation` to inspect cursor,
last error, recent issues and readiness. New router orders fail closed unless
the scanner has caught up within ten minutes and no unresolved incidents exist
for the configured router. Review each incident against the finalized chain,
order history and any manual refund or accounting action. After resolving it,
an authenticated operator may POST `transactionHash`, decimal string `logIndex`
and a non-secret `evidenceRef` to `/v1/operations/router-reconciliation/resolve`.
This records a disposition without crediting an order or moving funds. Retain
the incident and resolution records in backups. Apply migration 0011 before
using the new endpoint. Alert on failed scheduler runs,
stale `caught_up_at`, `last_error` and any issues. A fresh heartbeat alone does
not prove the scheduler will continue running. Preserve the scanner settings
when disabling new router orders so outstanding payments can still reconcile.
The encrypted backup includes scanner state and issues when the router schema
is present. Restore drills remain isolated. Do not expose credentials in logs.

## Scoped production pilot

The scoped-pilot API in this Cloudflare implementation permits one explicitly
created order while global intake remains paused. It does not send funds. This
feature must be deployed and migrated on the target service before using the
pilot script. A Sites deployment is a separate implementation and does not gain
this feature merely by updating this repository.

1. Deploy the reviewed release with global intake paused. Back up the database
   and apply `0012_scoped_pilot.sql` using the authorized database migration
   process. This Worker does not expose a scoped-pilot migration endpoint.
2. Verify `/readyz` reports `pilotSchemaReady: true`, both RPCs are healthy and
   `paymentIntakeOpen: false`. Verify the configured merchant recipient and the
   independent payer with the operator. Do not expose operations credentials.
3. An authenticated operator may POST `merchantId`, `expectedPayer` and a UUID
   `requestId` to `/v1/operations/pilot-orders`. The amount is fixed at 0.01
   native USDC on Base and the order expires in one hour. Reusing the same
   request ID returns the same order. The response contains a customer token;
   protect it as a credential. Other merchants cannot create ordinary orders
   while intake is paused.
4. The payer reviews the recipient, amount, network and fees in their wallet
   and independently approves any transaction. Submit the transaction hash for
   reconciliation and verify the receipt against the chain. An internal pilot
   is not external revenue. Never infer payment from an order creation.
5. Close the grant with authenticated
   `POST /v1/operations/pilot-orders/{id}/close`. Global pause or resume also
   revokes outstanding grants. Closing the checkout cannot prevent transfers
   made directly on chain. Preserve records and reconcile any late payments.

The Windows `scripts/sites-mainnet-pilot.ps1` helper is designed for a target
that implements these endpoints and serves the matching checkout. It requires
operator-owned DPAPI bundles and never signs or broadcasts. It refuses to open
the checkout when the scoped feature is unavailable. Confirm target compatibility
before use. Its `Pause` mode revokes all grants on a compatible service.

The production recovery verifier requires the atomic backup baseline, the
commercial payment tables and the shared transaction registry. Atomic snapshots
missing core merchant, payment, refund, webhook or accounting tables are rejected.
A partial router table group is also rejected. Older snapshots may still be
inspected in isolation, but a missing production coverage check prevents their
acceptance by the production recovery command. Optional historical tables are
reported as absent through the snapshot scope and cannot be inferred from zero
row counts.
