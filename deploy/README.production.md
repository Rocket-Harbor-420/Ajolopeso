# Self-hosted Base merchant API

This package runs the Ajolopeso merchant API in Base production mode behind a local reverse proxy and an external managed PostgreSQL database. Payments start paused. It does not deploy a smart contract, configure merchant accounts, publish a checkout, or move funds. The invoice router is optional; direct native-USDC payment verification can work without deploying it.

## Requirements

- A Docker Engine with Docker Compose v2 on an operator-controlled Linux host.
- A public HTTPS reverse proxy that terminates TLS and forwards to `127.0.0.1:8787`. Do not expose port 8787 directly to the Internet.
- A PostgreSQL database with a dedicated least-privilege application role, TLS, automated provider backups, and a tested restore path. The host name, database, port and role belong in a TLS `DATABASE_URL` secret; do not use `PG_SSL=disable` for production.
- Two Base mainnet HTTPS RPC endpoints on distinct provider origins. Confirm provider status, rate limits, transaction/receipt access and independence before use.
- Five secret files under `deploy/secrets/`: `database_url`, `customer_token_hmac_secret`, `operations_bearer_token`, `base_mainnet_rpc_url`, and `base_mainnet_rpc_fallback_url`. On a Linux host, make the files readable by the container's non-root `node` user (UID 1000) while restricting host access to the operator; verify each mounted file can be read before starting. Keep this directory out of source control and backups that are not encrypted. `.dockerignore` excludes the entire `deploy/` tree from the API image build context.
- For signed webhook delivery, also create `deploy/secrets/webhook_encryption_key` with a base64 encoding of exactly 32 random bytes. Store the recovery copy separately from the database backup. The worker decrypts endpoint signing keys only in memory. It does not need `WEBHOOK_SIGNING_SECRET`; that one is supplied only when registering an endpoint and is never written to the API or worker environment.
- The database URL must use the same TLS endpoint as the provider's approved database. Omit `sslmode` or set it to `verify-full`. The runtime rejects other URL query parameters except `application_name` and `connect_timeout` to prevent overrides of its certificate policy. The database certificate must chain to a CA trusted by Node. HMAC and operations bearer values must each contain at least 32 random bytes. Keep the HMAC value stable across restarts and backups.

## Prepare production mode (intake remains paused)

1. Copy `deploy/.env.example` to `deploy/.env`. Keep `PRODUCTION_PAYMENTS_ENABLED=false` while preparing. Set only nonsecret values there.
2. Create the five secret files listed above. Do not paste their contents in a terminal command, issue, report or repository. `DATABASE_URL` should include the database provider's TLS parameters. RPC files should contain HTTPS URLs from separate origins.
3. Review and record the exact API image source commit, database provider/region, secret ownership/recovery, both RPC origins, confirmation count, support contact, backup location and incident owner.
4. From the repository root, run `docker compose -f deploy/compose.production.yml config --quiet` and inspect the rendered configuration locally; never publish its output because it contains secret file paths and runtime settings.
5. With Node 22+, run `node --env-file=deploy/.env scripts/preflight-base-production.mjs`. This read-only preflight checks the required secret files, production flags, paused intake, PostgreSQL URL/TLS mode, two distinct Base RPC origins, Base chain IDs, and native-USDC bytecode/decimals. It prints only redacted validation results. A failed preflight exits nonzero. It does not connect to PostgreSQL, build a container, test backups, or enable payments.
6. After the production gates are satisfied, set `PRODUCTION_PAYMENTS_ENABLED=true`. Keep `PAYMENTS_PAUSED=true` for staging and first boot. Only after the exact production configuration, operator recovery, monitoring, terms, and controlled payment checks are accepted, set `PAYMENTS_PAUSED=false` and restart the API. If the variable is omitted, Compose defaults to `true`; the API also requires its persisted intake control and operations bearer credential.
7. Start the API and migrations with `docker compose -f deploy/compose.production.yml up --build -d`. If signed webhooks are part of the merchant launch, enable the worker profile: `docker compose -f deploy/compose.production.yml --profile webhooks up -d webhook-worker`. Confirm migrations completed, `/readyz` is healthy, and the public HTTPS proxy is still not serving customer checkout until configuration and launch tests pass. The worker profile requires the encryption-key secret file.
8. Provision one merchant with the CLI and the approved network/token/recipient allowlist. Keep limits low. Exercise an internal controlled payment only after the wallet, fee, terms and recovery checklist are ready. Reconcile it and confirm the persisted pause can stop new payment intake.

To stop the API, run `docker compose -f deploy/compose.production.yml stop api`. Do not use `down -v`: database is external and backups are managed separately.

## Backup and recovery

The database is external, so configure encrypted provider backups and point-in-time recovery according to that provider. Before any migration or release, capture a fresh backup. Store a second encrypted copy in a separate operator-controlled location; a backup on the same host is not disaster recovery. Record the backup's timestamp, database identity, schema version, encryption key location and restore test result. Never store a database URL, password, HMAC secret or RPC credential alongside an unencrypted dump.

Use `deploy/backup-postgres.sh` to create a custom-format dump encrypted to the public `age` recipient key. The private age identity is only needed for restore and should be stored separately in the operator's secure recovery location.

```sh
export PGHOST='database-provider-host'
export PGPORT='5432'
export PGDATABASE='ajolopeso'
export PGUSER='ajolopeso_app'
export PGPASSFILE='/secure/operator/path/ajolopeso.pgpass'
export PGSSLMODE='verify-full'
export PGSSLROOTCERT='/secure/operator/path/database-ca.pem'
export AGE_RECIPIENT='age1...'
BACKUP_DIR='/secure/encrypted-backup-path' ./deploy/backup-postgres.sh
```

The protected `.pgpass` line must match `host:port:database:user:password`, have mode 0600 or 0400, and remain outside the repository. Keep the CA outside the repository too. Test restoration into a separate empty recovery database with `AGE_IDENTITY_FILE=/secure/operator/path/age-identity ./deploy/restore-postgres.sh /secure/encrypted-backup-path/file.dump.age`; type the exact target when prompted. The scripts are templates, not a configured backup schedule or a verified recovery service. Record the observed RPO/RTO. A restore to production requires a separate maintenance plan and explicit operator confirmation because it replaces database objects.

The backup process needs only the public `AGE_RECIPIENT`. If `AGE_IDENTITY_FILE` is explicitly available in an isolated recovery environment, the script also decrypts and checks the archive. Keep the private identity out of the normal backup host when possible. Checksums use relative filenames so encrypted backups and their checksum files can be moved together. A checksum is not proof of a successful restore.

## Operational controls and limits

### Merchant interface distribution

The API container serves an explicit allowlist of dashboard and checkout assets on the same origin. After configuring the operator's HTTPS reverse proxy, open `/merchant` for the dashboard and `/checkout` for the checkout entry point. The dashboard derives the HTTPS checkout URL from its own origin; both clients use the same API origin. Configure the merchant's allowed checkout origin to that exact HTTPS origin. The API serves only named public assets, never the release directory. The CLI and reference connectors remain local tools. If hosting the interfaces separately, configure their URLs explicitly and review cookie and CORS behavior. No public proxy or merchant account is provisioned by staging.

### Production payment association and recovery

Direct ERC-20 transfers do not contain an order ID. The buyer must sign the order-scoped EIP-191 reconciliation message after sending the transfer. The API checks the signature against the transaction sender, the exact token, recipient and amount, the canonical block timestamp within the order window, and finality from both RPC providers. This initial flow supports externally owned accounts that can sign personal messages. Contract wallets and other signing schemes require a separately reviewed integration. Never request a recovery phrase.

If a wallet rejects the message or indexing is delayed, retain the transaction hash and verify it with the same sending account. An expired order can be reconciled only if its canonical transfer was included within its original time window. Cancelled orders are never reopened. A transfer included after expiry requires manual support review and must not trigger automatic fulfillment. Do not ask a buyer to send a second transfer. The checkout keeps a scoped access capability in the tab's history state for reload recovery; protect the device and do not send it to analytics. The original scoped link is needed to open a new tab or device.

### Read-only availability monitor

From the staged release, run `node scripts/monitor-production.mjs --url https://YOUR-API-ORIGIN` after the production API is configured and while intake is paused. After authorized activation, add `--expect-active`. The command checks liveness, database, persisted payment control, production mode, RPC health, token contracts and finality. It emits one JSON result and exits 0 on success, 1 for an unhealthy service and 2 for invalid invocation. It never signs or submits transactions. `--local` permits HTTP on loopback for local diagnostics only.

Configure an operator-owned scheduler to run the monitor every minute from outside the API host. Route nonzero exit status or missing runs to the incident owner, and test alert delivery and recovery before enabling intake. The monitor does not send alerts itself. Protect scheduler logs and avoid placing credentials in the URL. A healthy result does not establish payment settlement or backup recovery.

- `PAYMENTS_PAUSED` defaults to `true` in the compose file. Set it to `false` only after the production launch gates are accepted. The API also requires the operations bearer credential for persisted pause control. Preserve access to the secret through the operator's recovery process.
- `/healthz` is liveness. Compose uses `/readyz` for database plus chain readiness. Authenticated merchant routes have persistent PostgreSQL per-merchant request limits; the reverse proxy must still enforce TLS, edge/IP limits (including unauthenticated login traffic), request timeouts, monitoring and access logs with sensitive headers redacted.
- PostgreSQL is remote and TLS-verified. The API container is read-only, non-root, drops Linux capabilities and binds to loopback on the host.
- The compose file has no automatic public URL, merchant onboarding, backup schedule, alert destination, log shipping or HA configuration. Those require provider-specific setup and ownership before production launch.
- The `webhooks` profile runs the outbox delivery worker. Register an endpoint with `npm run webhooks:register -- --merchant-id <id> --url <public-https-url>` using operator-controlled environment secrets. Keep `WEBHOOK_SIGNING_SECRET` in the merchant handoff channel, never in routine logs or the worker. Confirm delivery/retries in the database and check DNS/endpoint ownership before registering a destination. The worker is intentionally opt-in; if it is not running, outbox events remain pending and merchants must not be told that webhook delivery is available.
- RPC endpoints and database hosting are not provisioned or priced here. Do not treat testnet CI success as a production deployment, payment or recovery test.
