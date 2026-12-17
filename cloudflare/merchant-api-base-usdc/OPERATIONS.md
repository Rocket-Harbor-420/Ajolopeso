# Ajolopeso Merchant API 0.8

The commercial route uses native USDC on Base Mainnet (chain ID 8453). A direct
ERC-20 transfer goes to the merchant recipient. There is no AJOP issuance,
custody contract, token approval or automatic refund transfer in this flow.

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

Apply the SQL migrations in order. Webhook tables can also be initialized by
authenticated operations. Encrypted backups include webhook configuration and
delivery state. Snapshots are best effort across tables, so pause intake and
quiesce dispatch before a recovery snapshot when possible. Restore only into
an isolated database first with `scripts/restore-backup-drill.mjs`. Keep the
encryption key separately recoverable. Never commit credentials.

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
