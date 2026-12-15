# Self-hosted Base merchant API

This package runs the Ajolopeso merchant API in Base production mode behind a local reverse proxy and an external managed PostgreSQL database. Payments start paused. It does not deploy a smart contract, configure merchant accounts, publish a checkout, or move funds. The invoice router is optional; direct native-USDC payment verification can work without deploying it.

## Requirements

- A Docker Engine with Docker Compose v2 on an operator-controlled Linux host.
- A public HTTPS reverse proxy that terminates TLS and forwards to `127.0.0.1:8787`. Do not expose port 8787 directly to the Internet.
- A PostgreSQL database with a dedicated least-privilege application role, TLS, automated provider backups, and a tested restore path. The host name, database, port and role belong in a TLS `DATABASE_URL` secret; do not use `PG_SSL=disable` for production.
- Two Base mainnet HTTPS RPC endpoints on distinct provider origins. Confirm provider status, rate limits, transaction/receipt access and independence before use.
- Five secret files under `deploy/secrets/`: `database_url`, `customer_token_hmac_secret`, `operations_bearer_token`, `base_mainnet_rpc_url`, and `base_mainnet_rpc_fallback_url`. On a Linux host, make the files readable by the container's non-root `node` user (UID 1000) while restricting host access to the operator; verify each mounted file can be read before starting. Keep this directory out of source control and backups that are not encrypted. `.dockerignore` excludes the entire `deploy/` tree from the API image build context.
- The database URL must use the same TLS endpoint as the provider's approved database; the API's certificate verification remains enabled. HMAC and operations bearer values must each contain at least 32 random bytes. Keep the HMAC value stable across restarts and backups.

## Prepare production mode (intake remains paused)

1. Copy `deploy/.env.example` to `deploy/.env`. Keep `PRODUCTION_PAYMENTS_ENABLED=false` while preparing. Set only nonsecret values there.
2. Create the five secret files listed above. Do not paste their contents in a terminal command, issue, report or repository. `DATABASE_URL` should include the database provider's TLS parameters. RPC files should contain HTTPS URLs from separate origins.
3. Review and record the exact API image source commit, database provider/region, secret ownership/recovery, both RPC origins, confirmation count, support contact, backup location and incident owner.
4. From the repository root, run `docker compose -f deploy/compose.production.yml config --quiet` and inspect the rendered configuration locally; never publish its output because it contains secret file paths and runtime settings.
5. To check the configuration before starting the API, set `PAYMENT_MODE=production`, `PRODUCTION_PAYMENTS_ENABLED=true`, `PAYMENTS_PAUSED=true` and `PG_SSL=verify` in the local `deploy/.env` file. Run `node --env-file=deploy/.env scripts/preflight-base-production.mjs` from the repository root with Node 22 or later. The check reads the five secret files, verifies the Base chain ID and native USDC metadata through both RPC origins, and emits a redacted result. It does not connect to PostgreSQL or send a transaction. The compose file still forces intake to remain paused.
6. After the production gates are satisfied, set `PRODUCTION_PAYMENTS_ENABLED=true`. This only allows the API to start in production mode; the compose file still forces `PAYMENTS_PAUSED=true`.
7. Start with `docker compose -f deploy/compose.production.yml up --build -d`. Confirm `migrate` completed, `/readyz` is healthy, and the public HTTPS proxy is still not serving customer checkout until configuration and launch tests pass.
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

### Rehearse encrypted recovery

The `PostgreSQL recovery drill` GitHub Actions workflow runs against a disposable
PostgreSQL 16 container with TLS. It creates synthetic merchant, order, fulfillment,
webhook and pause records, encrypts a backup, rejects a corrupted copy, restores
into a separate database and compares the recovered records and uniqueness
constraint. It does not access production or prove a production RPO or RTO.

To run it on a Linux machine with Docker, OpenSSL, age and PostgreSQL client tools
installed, run `bash deploy/test-postgres-recovery.sh` from the repository root.
The drill creates and removes only its own disposable container and temporary files.
For a real recovery, retain the age identity separately, use an empty recovery
database, and reconcile orders, transaction claims and fulfillment before enabling
intake. Keep the API paused throughout the recovery.

## Operational controls and limits

- `PAYMENTS_PAUSED=true` is fixed in the compose file. The API also requires the operations bearer credential for persisted pause control. Preserve access to the secret through the operator's recovery process.
- `/healthz` is liveness. Compose uses `/readyz` for database plus chain readiness. The reverse proxy must also enforce TLS, request limits, monitoring and access logs with sensitive headers redacted.
- PostgreSQL is remote and TLS-verified. The API container is read-only, non-root, drops Linux capabilities and binds to loopback on the host.
- The compose file has no automatic public URL, merchant onboarding, backup schedule, alert destination, log shipping or HA configuration. Those require provider-specific setup and ownership before production launch.
- RPC endpoints and database hosting are not provisioned or priced here. Do not treat testnet CI success as a production deployment, payment or recovery test.
