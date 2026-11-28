# Ajolopeso merchant API

This is a self-hosted Arbitrum Sepolia order and receipt-verification service. Its source is implemented, but no API instance, database, token contract, merchant, or production endpoint has been provisioned. It is not a production payment processor.

## Requirements

- Node.js 20 or newer.
- PostgreSQL 15 or newer, with TLS enabled for remote connections.
- An HTTPS Arbitrum Sepolia JSON-RPC provider.
- An Arbitrum Sepolia AJOP token deployment and merchant recipient address. Neither is supplied by this repository.
- A TLS reverse proxy in front of the API, with request rate limits, request timeouts, security headers, and restricted network access to the database.

## Configure and run

1. From `ajolopeso-core`, install the pinned dependencies with `npm ci`.
2. Create a PostgreSQL database and a dedicated least-privilege application role. The role needs schema/table access for this API only.
3. Set `DATABASE_URL`, `ARBITRUM_SEPOLIA_RPC_URL`, and a random `CUSTOMER_TOKEN_HMAC_SECRET` of at least 32 bytes in the deployment secret manager. Keep the HMAC secret stable across releases and merchant API-key rotations; loss of it invalidates per-order customer tokens. `PG_SSL=disable` is for isolated local development only. The server defaults to loopback; bind it to a private interface only behind the TLS proxy.
4. Apply the schema once using `npm run server:migrate`.
5. Create a merchant key for the deployed test token and exact HTTPS storefront origins:

   ```powershell
   npm run server:provision-merchant -- --name "Example Store" --token-address 0x1111111111111111111111111111111111111111 --recipient 0x2222222222222222222222222222222222222222 --origins https://shop.example,https://checkout.example
   ```

The command prints the merchant API key once. Put it in the merchant's server secret manager; never send it to the browser or commit it. The merchant's recipient is fixed at provisioning time. Customer tokens derive from the stable server-side HMAC secret, not the merchant API key, so idempotent retries keep working after merchant-key rotation.
6. Start with `npm run server:start`. Expose `/healthz` only as needed for the deployment health check.

## HTTP interface

- `POST /v1/merchant/orders`: merchant-server bearer API key plus `Idempotency-Key`; body `{ "amountAtomic": "2500000", "expectedPayer": "0x…", "ttlSeconds": 900 }`. `expectedPayer` and `ttlSeconds` are optional. The server chooses Arbitrum Sepolia, the token, and recipient from the merchant record. The response includes a scoped per-order bearer token; return that token only to the intended customer.
- `GET /v1/public/orders/{orderId}`: scoped order status; send `Authorization: Bearer <customerToken>`.
- `POST /v1/public/orders/{orderId}/transactions`: scoped token and `{ "transactionHash": "0x…" }`. Returns `202` while confirmations are insufficient, `200` once the configured confirmation threshold is met, and an error for a mismatched or invalid transfer.
- `POST /v1/public/orders/{orderId}/offline-intents`: scoped token and `{ "payload": "AJOP1:…" }`. Verifies a signed EIP-712 intent and atomically reserves its nonce. It always returns `202` with `paymentSettled: false`; an intent is not money and never marks the order paid.
- `GET /v1/merchant/orders/{orderId}/fulfillment-grant`: merchant-server bearer API key. Returns `409 order_not_confirmed` until settlement is confirmed. The first eligible request creates one durable grant (`201`); retries return the same grant ID and transaction hash (`200`). The response includes `{ id, merchantId, orderId, transactionHash, status: "confirmed", createdAt, replayed }`; it is the input shape for the reference adapter in `server/reference-store-fulfillment.js`. The merchant must use the grant ID as its downstream idempotency key.

Every order is bound to chain ID 421614, an ERC-20 token, recipient, amount in atomic units, a random order nonce, and expiry. The online verifier checks the chain, transaction calldata, successful receipt, exact `Transfer` event, payer constraint when configured, confirmation count, and single-use transaction hash. CORS is limited to the merchant's exact configured origins; order creation is intended for merchant servers, not browser clients.

## Operational limits and launch gates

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
- No retries/webhooks or merchant-facing refund/cancellation workflow are implemented. The fulfillment endpoint issues one durable entitlement record per confirmed order; it does not itself deliver an external product or service. A merchant's downstream delivery system must deduplicate by grant ID and make its own delivery transaction idempotent. A real merchant integration has not been rehearsed.
- Put rate limits and abuse controls at the reverse proxy. Alert on RPC failures, API errors, payment claim conflicts, database availability, and unusual request volume. Keep audit logs free of bearer tokens and personal data.
- Use a dedicated test database and test token first. Confirm schema backups, connection-pool limits, key rotation procedures, incident contact, retention policy, and independent security review before a public pilot.
- Run the SDK and server tests with `npm run test:sdk` and `npm run test:server`. These local tests do not replace a PostgreSQL integration run, chain end-to-end test, smart-contract review, or external audit.
- Run the adapter's SQL idempotency and API-to-delivery rehearsal with `npm run test:fulfillment-rehearsal`. It uses the pinned dev dependency PGlite to exercise a disposable PostgreSQL-compatible database, concurrent retries, and replay after restoring a snapshot. It does not replace a real merchant staging integration or external-store recovery test.
- Mainnet, public token issuance, sale, custody, and investor representations remain blocked by the project roadmap's legal, governance, security, and funding gates.
