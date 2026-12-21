# Ajolopeso Merchant API — Base / USDC

Maintained for Ajolopeso under operator José Roberto de la Vega Arvizu.

This is a sanitized source export, originally from Site version 23, source commit
`1ea86677d0c552ddfa37aa92d37e4458dcc0ad07`. The OpenAPI pilot routes and operations
instructions were updated in Site version 30, source commit
`7a1a0ac7020b99448209e688a7e3f89a880cf735`. The private Site project
identifier has been removed from the hosting manifest. The live service is
https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site
and its intake was paused at the 2026-12-17 verification.

## Scope

- Base Mainnet (8453), native USDC, 6 decimals, direct merchant transfers.
- Authenticated merchant orders, idempotency, checkout in Spanish and English,
  signed payer association, two-provider finalized receipt verification.
- Merchant dashboard, operator console, CSV export, credential rotation,
  durable pause, encrypted backups, signed webhook delivery with retries, full refund reconciliation and an append-only accounting ledger and scoped staff credentials.
- D1 binding `AJOLPESO_PAYMENT_DB` and private R2 binding
  `AJOLPESO_PAYMENT_BACKUPS`.

This service does not issue AJOP, custody funds or send transactions. A
contract wallet cannot currently sign the EIP-191 association. Refunds require
a separately authorized merchant transfer and manual reconciliation. No
commercial launch or real payment is established by local tests or readiness.

Orders may include an optional public description of up to 160 characters. The checkout shows the registered merchant name and the order description. Do not include private customer information. The description is bound to the idempotency key and stored with the order.

## Build and verification

Run `npm ci`, `npm test` with Node 24 or later, then `npm run build`. The checked-in
verification bundle is generated from pinned dependencies in `vendor/`.
To regenerate it, run `npm ci --prefix vendor` followed by
`npm run build --prefix vendor`. Third-party licenses are in
`vendor/THIRD_PARTY_LICENSES.txt`. The source export excludes Site credentials. Refunds require an independently authorized merchant transfer and do not support partial amounts.

Apply migrations in `drizzle/` in order. Read `OPERATIONS.md` for the
operator controls, webhook scheduling, recovery, and activation conditions.
Use `scripts/restore-backup-drill.mjs` only against an isolated database.
The snapshot is best effort per table and is not atomic. No scheduler is
provisioned by this source export.

## Version 23 transaction registry

Migrations 0013 and 0014 add the separately configured production adapter and a shared Base transaction registry. The adapter remains disabled by default. Migration 0014 aborts on conflicting historical claims. The hosting manifest intentionally omits the private Site project ID. Restore that ID only in the authorized Site checkout.
