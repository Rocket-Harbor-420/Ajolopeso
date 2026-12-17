# Ajolopeso merchant API

This is a self-hosted EVM order and receipt-verification service. Testnet is the default. An explicitly gated Base mainnet mode supports only native USDC (chain ID 8453); that code path is not evidence that a public API, production database, deployed contract, merchant, public checkout or live payment service exists. The repository does not contain a deployed AJOP token.

The current local route and schema contract is [`openapi.json`](./openapi.json). It documents the self-hosted API implementation; it does not advertise a hosted production service. `openapi.test.js` checks the JSON contract and implemented route coverage.

`GET /v1/merchant/security/audit` returns a bounded, metadata-only audit trail for staff access-key creation/revocation, merchant API-key rotation, and session creation/revocation. It requires an owner browser session; it never returns API key material, hashes, cookies, or request payloads. The merchant dashboard exposes this history to owner-role users. Both route and UI are repository features and still need deployed-environment validation.

The owner-only `GET/POST /v1/merchant/access-keys` and `DELETE /v1/merchant/access-keys/{keyId}` routes list bounded credential metadata, issue scoped `operator`/`finance`/`viewer` keys once, and revoke a key with its active sessions. The created key is returned in a `no-store` response and only its SHA-256 hash is persisted. The dashboard includes the management flow; it has not yet been exercised in staging or a real browser.

`merchant-api-postgres-integration.test.js` applies the schema and migrations to embedded PostgreSQL (PGlite), creates an order through the API, verifies a simulated Arbitrum Sepolia receipt, checks the persisted settlement row, exports the reconciled order, and confirms that the same transaction hash cannot be claimed by a second order. This exercises the local API/store/schema integration only; it is not staging, a live RPC payment, or a production readiness check.

## Requirements

- Node.js 20 or newer.
- PostgreSQL 15 or newer, with TLS enabled for remote connections.
- Testnet: at least one HTTPS JSON-RPC provider for an allowlisted EVM testnet. Production: two HTTPS Base mainnet RPC endpoints on different origins; the verifier queries both and uses their common payment evidence.
- A test ERC-20 deployment for the selected testnet and a merchant recipient address. This repository does not supply AJOP deployments.
- A TLS reverse proxy in front of the API, with request rate limits, request timeouts, security headers, and restricted network access to the database.

Authenticated merchant routes also use persistent PostgreSQL fixed-window limits (default 30 order creations, 120 order reads, 10 CSV exports and 60 other authenticated requests per merchant per minute). These protect authenticated application routes; unauthenticated login attempts and volumetric traffic still require edge/proxy controls. The API fails closed if the rate-limit store is unavailable.

## Configure and run

For a containerized staging candidate, use [`Dockerfile.api`](../Dockerfile.api), [`/.dockerignore`](../.dockerignore) and the [container staging runbook](../docs/launch/container-staging-runbook-2026-12-12.md). The image installs production dependencies, runs as the `node` user, and includes a liveness check. Configure orchestration readiness separately against `/readyz`; do not run mainnet mode from a staging environment.

1. From `ajolopeso-core`, install the pinned dependencies with `npm ci`.
2. Create a PostgreSQL database and a dedicated least-privilege application role. The role needs schema/table access for this API only.
3. Set `DATABASE_URL`, RPC endpoints for the selected mode, and a random `CUSTOMER_TOKEN_HMAC_SECRET` of at least 32 bytes in the deployment secret manager. Testnet is the default mode and reads `BNB_TESTNET_RPC_URL`, `X_LAYER_TESTNET_RPC_URL`, `POLYGON_AMOY_RPC_URL`, `ARBITRUM_SEPOLIA_RPC_URL`, `BASE_SEPOLIA_RPC_URL`, `ETHEREUM_SEPOLIA_RPC_URL` and the opt-in `ARC_TESTNET_RPC_URL`. Keep the HMAC secret stable across releases and merchant API-key rotations; loss of it invalidates per-order customer tokens. `PG_SSL=disable` is for isolated local development only. The server defaults to loopback; bind it to a private interface only behind the TLS proxy.
4. Apply the schema migrations using `npm run server:migrate`. The database accepts the existing testnets plus Base mainnet and stores revocable merchant browser sessions; the application runtime still rejects Base unless production mode is explicitly enabled. Existing merchants and orders remain unchanged.
5. Create a merchant key for a deployed test token and exact HTTPS storefront origins. Choose `--environment testnet`; supply the token's display symbol and decimals so the sandbox checkout can show its amount correctly. This metadata is merchant-configured and does not verify token identity or value:

   ```powershell
   npm run server:provision-merchant -- --environment testnet --name "Example Store" --chain-id 84532 --token-address 0x1111111111111111111111111111111111111111 --token-symbol TST --token-decimals 6 --recipient 0x2222222222222222222222222222222222222222 --origins https://shop.example,https://checkout.example
   ```

The command prints the merchant API key once. Put it in the merchant's server secret manager; never send it to the browser or commit it. The merchant's recipient is fixed at provisioning time. Customer tokens derive from the stable server-side HMAC secret, not the merchant API key, so idempotent retries keep working after merchant-key rotation. To provision Base USDC, choose `--environment production`, set both `PAYMENT_MODE=production` and `PRODUCTION_PAYMENTS_ENABLED=true` in the trusted operator environment, and use chain ID `8453` with the official Base USDC address shown below. Token name/decimals are taken from the production allowlist. Do this only after the production launch checklist is complete.

Production payment intake starts paused by default. The first request initializes the durable PostgreSQL control from `PAYMENTS_PAUSED` (or the production-safe default); afterwards the database state is authoritative across API replicas and restarts. Production requires a 32+ byte `OPERATIONS_BEARER_TOKEN`, stored in the hosting secret manager. Read state with `GET /v1/operations/payment-intake` and pause/resume immediately with `POST /v1/operations/payment-intake` and JSON `{"paused":true}` or `{"paused":false}` using `Authorization: Bearer <token>`. Changes are recorded in `ajolopeso.global_payment_control_audit`. The order-creation transaction locks the control row while inserting, so a pause call waits for any order creation already in flight; once pause returns, later order creates are rejected. The public checkout tells buyers not to start a payment while paused. Existing transaction hashes remain available for reconciliation; no software pause can stop an on-chain transfer already broadcast. The paused state does not itself cancel existing orders; merchants may cancel eligible unsubmitted orders individually.

### Private HTTP metrics

The API process exposes Prometheus text metrics at `GET /metrics` only when `METRICS_BEARER_TOKEN` is configured with at least 32 characters. Send `Authorization: Bearer <token>` from a private scraper; missing or invalid configuration returns 404. Restrict this route to the monitoring network at the reverse proxy and keep the token in the secret manager. HTTP counters and latency histograms use normalized route templates; a separate payment-verification counter records only allowlisted chain ID and one bounded outcome (`pending`, `confirmed`, `rpc_unavailable`, `duplicate`, or `rejected`). Metrics do not include order IDs, wallet addresses, API keys or customer tokens. They are in-memory and reset on restart; they do not replace durable payment reconciliation, an external scraper or alert delivery. `/healthz` is process liveness; `/readyz` checks PostgreSQL and configured RPCs.

### Rotate a merchant API key

Generate a replacement key in the operator's approved secret manager and pipe it to the command through stdin; do not put it in command arguments, shell history, a browser, or a log. Rotation immediately invalidates the prior key and revokes all active browser sessions for that merchant. The database stores only the SHA-256 hash and an audit row with the count of revoked sessions. Keep the new key in the merchant server secret manager before running rotation, and update its application configuration immediately afterward. If the process fails, it prints no key material; check the exit status and database audit row before retrying.

```powershell
Get-Content -Raw $env:AJOP_MERCHANT_API_KEY_FILE | npm run server:rotate-merchant-api-key -- --merchant-id <merchant-id>
```

The operator is responsible for supplying the secret file through the configured secret manager; this command does not create, display, or back up the key. Do not run it against production until the secret has been staged for the merchant application and a recovery path is confirmed.

### Staff access roles

The provisioned merchant key is the `owner` credential. An owner can create separate named staff credentials with least-privilege roles. Keys are made outside this process by the operator's secret manager and piped through stdin; Ajolopeso stores only their hashes. The roles are:

- `operator`: create/cancel orders, view records and fulfillment, and retry webhooks.
- `finance`: view records and create, cancel-before-send, or reconcile refund transfers.
- `viewer`: read merchant orders, exports, refund history and webhook status.
- `owner`: the original merchant key; full merchant API access, including revoking browser sessions and disabling webhook endpoints.

```powershell
Get-Content -Raw $env:AJOP_MERCHANT_API_KEY_FILE | npm run server:merchant-access-keys -- --action add --merchant-id <merchant-id> --label "cashier-1" --role operator
npm run server:merchant-access-keys -- --action list --merchant-id <merchant-id>
npm run server:merchant-access-keys -- --action revoke --merchant-id <merchant-id> --key-id <access-key-uuid>
```

Creation/revocation and metadata audit are transactional. Revoking a key also invalidates sessions created from that key only. A key is accepted by the API for its role; browser sessions retain that role. The dashboard shows the role and hides actions the role cannot perform, while the server enforces the same permissions independently. These are named API credentials, not verified human identity or SSO; do not share one key among people. The owner remains the recovery authority. No production key has been created and the local migration has not been applied to a live database.
6. Start with `npm run server:start`. `/healthz` is process liveness only. Configure the orchestrator's readiness probe against `/readyz`; it requires a successful PostgreSQL `SELECT 1` and a matching chain ID from every configured HTTPS RPC. In production mode it also requires support for the `finalized` block tag, non-empty bytecode, and allowlisted decimals on every configured production token contract. The receipt verifier checks that the transaction and receipt share the canonical block hash and does not settle Base orders until that block is at or below the RPC's finalized head and the configured minimum confirmation depth is met. These are independent-provider sanity checks, not proof of token authenticity or RPC honesty. The response returns booleans and public network metadata only, never RPC URLs.

## HTTP interface

The local OpenAPI 3.1 description is [`docs/technical/merchant-api-openapi-2026-12-12.yaml`](../docs/technical/merchant-api-openapi-2026-12-12.yaml). Keep it synchronized with route behavior before publishing or generating a client. It describes this workspace's API, not an already hosted service.

## Signed webhook delivery (implemented; not deployed)

When an order confirms, the PostgreSQL transaction inserts one durable `order.confirmed` delivery for each active subscribed endpoint. Start `npm run webhooks:worker` as a separate process or use the opt-in `webhooks` profile in `deploy/compose.production.yml`. The container worker reads `WEBHOOK_ENCRYPTION_KEY_FILE`; local use may read the value from the operator's secret manager. Register endpoints only from the trusted operator environment with `npm run webhooks:register -- --merchant-id <id> --url <https-url>`. Registration requires the endpoint owner to configure the same signing secret at their receiver. The command stores that secret AES-256-GCM encrypted and never prints it; `WEBHOOK_ENCRYPTION_KEY` must remain in an external secret manager and have a separately recoverable backup. Losing it makes stored webhook secrets undecryptable, requiring endpoint secret rotation and re-registration. `WEBHOOK_SIGNING_SECRET` is needed only during registration and should not be present in the long-running API or worker environment. Use a unique signing secret per endpoint.

Only HTTPS hostnames on port 443 are accepted. Registration and every attempt resolve DNS, reject the delivery if any answer is private/special, pin the HTTPS connection to the validated public answer and do not follow redirects. The deny list is based on the [IANA IPv4 special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry) and [IANA IPv6 special-purpose registry](https://www.iana.org/assignments/iana-ipv6-special-registry); recheck those registries during security reviews. Each attempt signs the exact UTF-8 JSON body as `HMAC-SHA256(secret, timestamp + "." + body)`, sent as `X-Ajolopeso-Timestamp` and `X-Ajolopeso-Signature: sha256=<hex>`, with stable `X-Ajolopeso-Event-ID` and `X-Ajolopeso-Event-Type`. Receivers should verify the signature in constant time, enforce a short timestamp window and deduplicate the event ID; delivery is at least once. HTTP 2xx marks delivery complete. HTTP 408, 429, 5xx and transport errors retry with capped exponential backoff for at most 10 attempts; other HTTP errors go to `dead` on the first attempt. Payloads and destination URLs are not written to worker logs.

Only `order.confirmed` is currently emitted. The authenticated merchant API and local dashboard expose endpoint host/status, paginated delivery history, endpoint deactivation and manual retry of dead deliveries. Responses omit endpoint paths, signing ciphertext and event payloads. Deactivation stops queued deliveries and blocks future claims; an HTTP request already in flight may still reach the receiver. Rotate a destination or signing secret by registering a new endpoint and deactivating the old one. Retry preserves the event ID, resets the automatic attempt counter and increments a separate manual-retry counter; receivers must deduplicate. No webhook endpoint is configured in this workspace and the worker has not been deployed.

- `POST /v1/merchant/orders`: merchant-server bearer API key plus `Idempotency-Key`; body `{ "amountAtomic": "2500000", "expectedPayer": "0x…", "ttlSeconds": 900 }`. `expectedPayer` and `ttlSeconds` are optional. The server chooses the testnet, token, and recipient from the merchant record. An order cannot be created for a testnet without a configured RPC. The response includes a scoped per-order bearer token; return that token only to the intended customer.
- `GET /v1/merchant/orders?limit=100&offset=0`: merchant-server bearer API key or same-origin merchant session; returns a bounded page of that merchant's orders and filtered total. Supports optional `status=pending|confirmed|expired|cancelled`, exact UUID `orderId`, inclusive RFC3339 `from` and exclusive RFC3339 `to` timestamps. Does not return customer bearer tokens or hashes of credentials.
- `POST /v1/merchant/sessions/revoke-all`: merchant API key or same-origin session; invalidates all unexpired browser sessions immediately, writes an audit event and clears the current cookie. `DELETE /v1/merchant/session` revokes only the current session.
- `GET /v1/merchant/orders?format=csv`: authenticated CSV export with the same filters. `limit` supports up to 500 and `offset` can page through larger reports; export the current page and repeat to retrieve a larger result set.
- `GET /v1/merchant/webhooks`: lists each endpoint's ID, hostname, subscribed events and active state. It omits URL paths, query parameters and signing credentials.
- `DELETE /v1/merchant/webhooks/{endpointId}`: deactivates an endpoint, terminally stops its queued deliveries and records an audit entry. Repeating the request is safe. It cannot cancel a request already in flight.
- `GET /v1/merchant/webhooks/{endpointId}/deliveries?status=pending|delivered|dead&limit=100&offset=0`: paginated history with status, attempts and sanitized error codes. Event payloads and secrets are never returned.
- `POST /v1/merchant/webhooks/{endpointId}/deliveries/{deliveryId}/retry`: queues a dead delivery for an active endpoint. The event ID stays stable and the receiver must deduplicate retries.
- `POST /v1/merchant/orders/{orderId}/cancel`: authenticated cancellation of a pending order only if the API has not recorded a submitted transaction hash. Retries return the cancelled order. If a payment was already broadcast but its hash was not submitted before cancellation, the chain transfer cannot be reversed and requires merchant review.
- `GET /v1/public/orders/{orderId}`: scoped order status; send `Authorization: Bearer <customerToken>`.
- `POST /v1/public/orders/{orderId}/transactions`: scoped token and `{ "transactionHash": "0x…" }`. Returns `202` while confirmations are insufficient, `200` once the configured confirmation threshold is met, and an error for a mismatched or invalid transfer.
- `POST /v1/public/orders/{orderId}/offline-intents`: scoped token and `{ "payload": "AJOP1:…" }`. Currently available only for Arbitrum Sepolia; other allowlisted testnets return `501 offline_intents_only_support_arbitrum_sepolia`. On Arbitrum Sepolia it verifies a signed EIP-712 intent and atomically reserves its nonce. It always returns `202` with `paymentSettled: false`; an intent is not money and never marks the order paid.
- `POST /v1/merchant/orders/{orderId}/fulfillment-grant`: merchant-server bearer API key. Returns `409 order_not_confirmed` until settlement is confirmed. The first eligible request creates one durable grant (`201`); retries return the same grant ID and transaction hash (`200`). The response includes `{ id, merchantId, orderId, transactionHash, status: "confirmed", createdAt, replayed }`; it is the input shape for the reference adapter in `server/reference-store-fulfillment.js`. The merchant must use the grant ID as its downstream idempotency key. `GET` is rejected with `405`; reading a resource must not trigger a fulfillment side effect.
- `POST /v1/merchant/orders/{orderId}/refunds`: creates a 30-minute refund reservation for a confirmed order, addressed to the actual payer captured from its verified payment. Active reservations and completed refunds cannot exceed the paid amount. Creating an intent does not move funds.
- `POST /v1/merchant/refunds/{refundId}/transactions`: verifies the merchant's separately sent transfer to the original payer, exact token and amount, success receipt and confirmation count. `202` means the RPC has not indexed the transaction yet or confirmations are still pending; `200` records it as confirmed. The sender address is recorded for reconciliation, but the API does not claim that address is owned by the merchant.
- `DELETE /v1/merchant/refunds/{refundId}`: releases a reservation only before a transaction hash has been submitted. A submitted transfer cannot be cancelled by the API.
- `GET /v1/merchant/orders/{orderId}/refunds`: lists the merchant's refund reservations and confirmed transfer evidence.

Every order is bound to an enabled chain ID, an ERC-20 token, recipient, amount in atomic units, a random order nonce, and expiry. Testnet merchants may use their configured test token. Base production mode is restricted to native USDC at `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`; it rejects other Base tokens. The online verifier checks the RPC chain ID, transaction calldata, successful receipt, exact `Transfer` event, payer constraint when configured, confirmation count, and single-use transaction hash. Production queries both configured RPC origins, compares transaction, receipt/events and canonical receipt-block evidence, uses the lower observed latest/finalized heights, and leaves a payment pending if receipt/block evidence disagrees. A provider outage fails closed; it does not use a single provider as a settlement fallback. Different URL origins do not prove independent ownership or infrastructure. CORS is limited to the merchant's exact configured origins; order creation is intended for merchant servers, not browser clients.

The current API verifies a direct ERC-20 transfer from the buyer to the merchant's fixed recipient address. It does not use the separate `BaseUsdcInvoiceRouter` contract, custody funds or send refunds. The local API supports reserving a refund amount and verifying a separate merchant-sent transfer to the recorded payer; this does not execute or authorize that transfer. There are no store-platform plugins. A local static merchant dashboard and checkout prototype live in `products/merchant-toolkit`; they have not been deployed or connected to a production merchant API. The confirmed-order webhook outbox/worker has a production Compose profile but is not deployed and has no configured endpoint. These components must be hosted and rehearsed before being represented as available. The direct-transfer route avoids token approvals and a contract transaction per invoice; the merchant remains responsible for treasury custody and refund execution.

Merchant-facing payment and refund guidance is in [`products/merchant-toolkit/SUPPORT.md`](../products/merchant-toolkit/SUPPORT.md). Internal incident handling and proposed response targets are in [`docs/operations/merchant-support-and-incident-runbook-2026-12-12.md`](../docs/operations/merchant-support-and-incident-runbook-2026-12-12.md); those targets are not a public SLA, and the public contact has not been verified as a staffed support desk.

## Production mode configuration (Base/USDC only)

Production startup fails closed unless all settings are present:

```text
PAYMENT_MODE=production
PRODUCTION_PAYMENTS_ENABLED=true
PAYMENTS_PAUSED=true
OPERATIONS_BEARER_TOKEN=<random secret, 32+ bytes, secret-manager only>
BASE_MAINNET_RPC_URL=https://<provider-a>/...
BASE_MAINNET_RPC_FALLBACK_URL=https://<independent-provider-b>/...
MIN_CONFIRMATIONS=<operator-selected integer, at least 2>
```

The migration adds chain ID 8453 to database constraints, but this does not enable production runtime traffic. Production still requires two genuinely independent RPC providers, TLS reverse proxy and abuse controls, production database and backups, defined response/refund procedures, verified merchant control, tested reconciliation and the rest of the release checklist. Do not copy staging secrets into a public repository or browser bundle.

## Operational limits and launch gates

### PostgreSQL backup and restore

The local encrypted logical-backup and loopback-only restore-drill scripts are documented in [`docs/operations/merchant-database-backup-restore-2026-12-12.md`](../docs/operations/merchant-database-backup-restore-2026-12-12.md). They are not a live backup service and do not configure provider snapshots/WAL/PITR, scheduling, remote replication or alerting. Run a staging restore before production and record both restore duration and application-level reconciliation.

### Rehearse recovery with synthetic orders

From `ajolopeso-core`, run the following in PowerShell. The rehearsal loads the merchant SQL schema into an in-memory PGlite database, snapshots it, closes it and starts a fresh instance from the snapshot. It checks the merchant/order/payment relationship and duplicate claim rejection.

```powershell
$lab = Join-Path ([IO.Path]::GetTempPath()) ("ajolopeso-recovery-" + [guid]::NewGuid())
npm install --prefix $lab --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.5.17
node scripts/rehearse-order-recovery.mjs (Join-Path $lab 'node_modules/@electric-sql/pglite/dist/index.js')
```

The operator handoff additionally requires a timed restore from the deployment's own backup into an isolated PostgreSQL instance and a scoped order lookup using the recovered configuration. Record the backup timestamp, restore duration and reconciliation result. The public D1 testnet service uses a separate data store.

### Run the PostgreSQL merchant-flow integration rehearsal

With the pinned dependencies installed and a disposable local PostgreSQL database available, run this from `ajolopeso-core` in PowerShell:

```powershell
$env:AJOLPESO_TEST_DATABASE = '1'
$env:DATABASE_URL = 'postgres://postgres:LOCAL_TEST_PASSWORD@127.0.0.1:5432/ajotest?sslmode=disable'
node scripts/verify-merchant-postgres-e2e.mjs
Remove-Item Env:AJOLPESO_TEST_DATABASE
Remove-Item Env:DATABASE_URL
```

The harness refuses non-local database hosts and database names other than `test` or `ajotest`. It installs the merchant schema, creates synthetic merchants and orders through the real API and PostgreSQL adapter, then removes its fixture rows. Its RPC responses are simulated. It verifies rejection of a wrong network, token, recipient, amount and failed receipt; pending status before the configured confirmation count; confirmation at the threshold; persistence after rereading through the API; rejection of a second claim; and a simultaneous claim race where only one order can confirm. The dated run record is [`docs/qa/merchant-postgres-e2e-2026-11-23.md`](../docs/qa/merchant-postgres-e2e-2026-11-23.md).

This verifies the API-to-PostgreSQL path and database claim behavior. It does not verify a live Arbitrum Sepolia payment or RPC provider.

- The API has passed the disposable local PostgreSQL rehearsal above, but no deployment database or live Arbitrum Sepolia RPC has been connected and the API has not been deployed. No real order, payment, or revenue has been created or confirmed.
- The local API has a signed `order.confirmed` outbox and retry worker; no webhook endpoint is configured and neither API nor worker is deployed. Refund evidence tracking is implemented locally: an intent reserves value and verifies a separate merchant-sent transfer, but does not send or authorize that transfer. The local merchant API and panel support cancellation of pending, unsubmitted orders; a production deployment has not been rehearsed. The fulfillment endpoint issues one durable entitlement record per confirmed order; it does not itself deliver an external product or service. A merchant's downstream delivery system must deduplicate by grant ID and make its own delivery transaction idempotent. A real merchant integration has not been rehearsed. Support guidance and incident handling are documented, but no staffed production support channel or public response commitment is established.
- Put rate limits and abuse controls at the reverse proxy. Alert on RPC failures, API errors, payment claim conflicts, database availability, and unusual request volume. Keep audit logs free of bearer tokens and personal data.
- Use a dedicated test database and test token first. Confirm schema backups, connection-pool limits, key rotation procedures, incident contact, and retention policy before connecting a real merchant. Publish the deployed source version, network, contract address, and transaction record so anyone can inspect them.
- Run the SDK and server checks with `npm run test:sdk` and `npm run test:server`. These local checks help catch defects; they do not replace a PostgreSQL integration run, a chain end-to-end rehearsal, or a real merchant staging integration.
- Run the adapter's SQL idempotency and API-to-delivery rehearsal with `npm run test:fulfillment-rehearsal`. It uses the pinned dev dependency PGlite to exercise a disposable PostgreSQL-compatible database, concurrent retries, and replay after restoring a snapshot. It does not replace a real merchant staging integration or external-store recovery test.
- A public review of source code and transactions can continue after deployment. No external audit is a launch prerequisite; the production setup still needs its approved network, exact addresses and roles, funded operating costs, monitoring, support, and recovery procedures.
