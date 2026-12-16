# Ajolopeso Merchant API — Base / USDC

Maintained for the Ajolopeso project under operator José Roberto de la Vega Arvizu.

This Worker source is derived from the owner-controlled Sites production-candidate source commit `d79ce9bca3f8284c11e2f0aad674ec92ed32f7e2`. The candidate Site's private project identifier is intentionally omitted. Worker logic, migrations, and build/restore scripts are carried over from that commit. Two frontend files had trailing blank lines normalized; the Site-specific project identifier was removed and package metadata was renamed for this repository.

## Scope

- Base mainnet (chain ID 8453), native USDC (6 decimals).
- Merchant order creation, payment receipt verification, reconciliation, operator-controlled pause, and encrypted backups to private R2.
- D1 binding: `AJOLPESO_PAYMENT_DB`.
- R2 binding: `AJOLPESO_PAYMENT_BACKUPS`.

This service does not deploy or issue the AJOP token. It does not custody customer funds or send on-chain transactions. It verifies merchant-directed USDC transfers. The current source has no merchant refund endpoint; refunds require a separately documented manual process and direct merchant authorization.

## Build

Run `npm run build` from this directory to copy `src/` and the binding manifest into `dist/` for a Sites Worker deployment. The deployment must bind project-owned D1 and private R2 resources; never copy staging secrets or data. The two intake gates (`PAYMENT_MODE`, `PRODUCTION_PAYMENTS_ENABLED`) and durable D1 pause must remain closed until the operator verifies the target Site, cost limits, credentials, recovery, monitoring, support, and first-pilot terms.

The private production candidate is deployed with intake closed. The existing local restore drill targets in-memory SQLite; it is not a D1 recovery demonstration. `scripts/restore-backup-to-d1.mjs` is a recovery implementation draft for a separate D1 database. It requires a scoped D1 API token in `CLOUDFLARE_API_TOKEN`, account and database IDs in environment variables, and the backup key through stdin. It refuses populated targets, forces the restored payment-control row to remain paused, and checks restored row counts. Do not run it against the live service database. Cloudflare documents the D1 REST query batch format but its public docs do not state the same atomic rollback guarantee documented for the Worker binding `DB.batch()`; first validate the REST batch failure behavior in a disposable isolated D1. Real-D1 restoration has not been executed.

## Provenance

- Source Site version: 1
- Source commit: `d79ce9bca3f8284c11e2f0aad674ec92ed32f7e2`
- Operator/project attribution: José Roberto de la Vega Arvizu / Ajolopeso
