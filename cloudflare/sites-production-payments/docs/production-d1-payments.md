# Base USDC commercial payment service

Version 1, 17 December 2026. Owner José Roberto de la Vega Arvizu. Status prepared, disabled by default.

This server-side service creates merchant orders and reconciles direct native USDC transfers on Base (chain 8453). It does not mint AJOP, custody funds, initiate transfers, or deploy a smart contract. No production payment is claimed by the simulated tests. The existing testnet routes remain separate.

## Configuration

The Site needs its `AJOLPESO_DB` D1 binding and migration `0010_production_payment_orders.sql`. Configure these environment bindings through the operator's secure deployment mechanism. Never commit their values.

| Binding | Purpose |
| --- | --- |
| `AJOP_PRODUCTION_ENABLED` | Set to `true` only after operator acceptance. Otherwise all private routes fail closed. |
| `AJOP_PRODUCTION_RECIPIENT` | Operator-controlled, nonzero EVM receiving address on Base. Verify custody and recovery first. |
| `AJOP_PRODUCTION_MAX_ATOMIC` | Maximum order in USDC atomic units, six decimal places. |
| `AJOP_PRODUCTION_MERCHANT_KEY` | Unique high-entropy bearer credential, at least 32 characters, for the merchant backend only. |
| `AJOP_PRODUCTION_OPERATOR_KEY` | Separate high-entropy bearer credential for the operator control endpoint. |
| `AJOP_BASE_RPC_PRIMARY`, `AJOP_BASE_RPC_SECONDARY` | Independent HTTPS Base RPC origins supporting finalized blocks. Restrict and protect provider credentials. |

The service starts paused. An authenticated operator must explicitly unpause it. Do not expose bearer credentials in browser code or logs. Establish independent recovery for the receiving wallet and securely store the service credentials before enabling. Use the control route to pause new orders; existing orders can still be reconciled. Disabling the environment flag also disables reconciliation.

## Integration

All routes below are relative to `/api/v1/production`. Use HTTPS and server-side bearer credentials. JSON request bodies are limited to 4096 bytes.

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /health` | Public | Reports configuration and pause status without credentials. |
| `GET /control` | Operator | Reads pause status. |
| `POST /control` | Operator | Set `{"paused":true}` or `false`; changes are recorded in D1. |
| `POST /orders` | Merchant | Requires `Idempotency-Key` of 16–128 alphanumeric, underscore or hyphen characters and JSON `{"amountAtomic":"2500000","reference":"order-123"}`. |
| `GET /orders/{id}` | Merchant | Reads the server-side order. |
| `POST /orders/{id}/authorization` | Merchant | Supply `{"transactionHash":"0x…"}` to obtain the order-scoped personal-sign message. |
| `POST /orders/{id}/verify` | Merchant | Supply `transactionHash` and `payerAuthorization`. The payer signs the returned message using EIP-191. |

The verifier checks the token, amount, recipient, payer signature, canonical block, finalized height and at least 12 confirmations against two RPC origins. D1 enforces unique transaction hashes. Fulfillment must wait for `order.status` to become `confirmed`; a pending response requires later reconciliation. A signature binds an existing transfer to an order and does not authorize spending. Only direct ERC-20 transfers from a signing EOA are supported.

## Acceptance and recovery

Run `node --test worker/production-payments.test.mjs` on Node 24 or later. The tests use SQLite and simulated RPC evidence, including a real signature from a test fixture. They do not move funds. Independently review the implementation, test a staging deployment, verify both RPC providers, validate custody and recovery, and obtain operator approval before activation. This service has no customer checkout UI or automated fulfillment yet.

For incident response, pause intake through the operator control route, preserve D1 audit records and reconcile outstanding transactions. Restore access through the operator's secure credential store. Rotate bearer credentials after exposure. Test restoration from an authorized D1 backup and confirm the receiving wallet independently.

## Rebuild

Install `esbuild@0.25.12` and `viem@2.58.8` in a separate directory, set `AJOP_BUILD_DEPS` to that directory and run `node scripts/build-production-payments.mjs`, then run the tests and `node scripts/build-worker.mjs`. SDK source is vendored in `worker/vendor/sdk` under the accompanying Ajolopeso license. The bundled dependencies retain their license notices.
