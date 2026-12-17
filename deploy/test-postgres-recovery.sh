#!/usr/bin/env bash
# Disposable local Docker drill. Never connects to an operator database.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

for tool in docker openssl age age-keygen pg_dump pg_restore psql createdb sha256sum node; do
  command -v "$tool" >/dev/null || { printf 'Missing tool: %s\n' "$tool" >&2; exit 2; }
done

tmp=$(mktemp -d)
container="ajolopeso-recovery-${RANDOM}-$$"
started=false
cleanup() {
  if [[ "$started" == true ]]; then docker rm -f "$container" >/dev/null 2>&1 || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
umask 077
mkdir "$tmp/tls" "$tmp/backups" "$tmp/corrupt"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
  -keyout "$tmp/tls/server.key" -out "$tmp/tls/server.crt" \
  -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' >/dev/null 2>&1

docker run -d --name "$container" -p 127.0.0.1::5432 \
  -e POSTGRES_PASSWORD=disposable-recovery-only \
  -v "$tmp/tls:/tls:ro" --entrypoint /bin/bash postgres:16 -c '
    install -o postgres -g postgres -m 600 /tls/server.key /tmp/server.key
    install -o postgres -g postgres -m 644 /tls/server.crt /tmp/server.crt
    exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/server.crt -c ssl_key_file=/tmp/server.key
  ' >/dev/null
started=true

# Override any inherited connection settings, including connection strings.
unset PGOPTIONS PGSERVICE PGSERVICEFILE PGPASSWORD DATABASE_URL
export PGHOST=localhost PGHOSTADDR=127.0.0.1 PGUSER=postgres
PGPORT=$(docker port "$container" 5432/tcp)
export PGPORT="${PGPORT##*:}"
export PGSSLMODE=verify-full PGSSLROOTCERT="$tmp/tls/server.crt" PGPASSFILE="$tmp/pgpass"
printf '*:%s:*:postgres:disposable-recovery-only\n' "$PGPORT" > "$PGPASSFILE"
chmod 600 "$PGPASSFILE"
export PGDATABASE=postgres
ready=false
for attempt in {1..60}; do
  if psql -X -qAt -c 'SELECT 1' >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]] || { docker logs "$container" >&2; exit 1; }
createdb recovery_drill_source
createdb recovery_drill_target
export PGDATABASE=recovery_drill_source

# Exercise the production migration entry point with a file-mounted URL and
# certificate-verified TLS. This database and credential are disposable.
printf 'postgresql://postgres:disposable-recovery-only@localhost:%s/recovery_drill_source?sslmode=verify-full' "$PGPORT" > "$tmp/database-url"
NODE_EXTRA_CA_CERTS="$tmp/tls/server.crt" DATABASE_URL_FILE="$tmp/database-url" \
  PG_SSL=verify PAYMENT_MODE=production node server/migrate.js >/dev/null

psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO ajolopeso.merchants
  (id, name, api_key_sha256, chain_id, token_address, token_symbol, token_decimals, recipient)
VALUES ('drill-merchant', 'Recovery fixture', repeat('a',64), 421614, '0x'||repeat('1',40), 'TST', 6, '0x'||repeat('2',40));
INSERT INTO ajolopeso.orders
  (id, merchant_id, status, chain_id, token_address, token_symbol, token_decimals, recipient,
   amount_atomic, order_nonce, order_hash, customer_token_sha256, idempotency_key, request_digest,
   expires_at, submitted_transaction_hash, transaction_hash, confirmed_block, confirmed_at)
VALUES ('drill-order', 'drill-merchant', 'confirmed', 421614, '0x'||repeat('1',40), 'TST', 6,
  '0x'||repeat('2',40), 2500000, 1, '0x'||repeat('b',64), repeat('c',64), 'drill-idempotency-0001',
  repeat('d',64), now() + interval '1 hour', '0x'||repeat('e',64), '0x'||repeat('e',64), 32, now());
INSERT INTO ajolopeso.fulfillment_grants (id, merchant_id, order_id, transaction_hash)
VALUES ('00000000-0000-0000-0000-000000000001', 'drill-merchant', 'drill-order', '0x'||repeat('e',64));
INSERT INTO ajolopeso.webhook_endpoints (id, merchant_id, url, signing_secret_ciphertext, event_types)
VALUES ('00000000-0000-0000-0000-000000000002', 'drill-merchant', 'https://example.invalid/hook',
  'fixture-ciphertext', ARRAY['order.confirmed']);
INSERT INTO ajolopeso.webhook_deliveries (endpoint_id, merchant_id, order_id, event_type, payload)
VALUES ('00000000-0000-0000-0000-000000000002', 'drill-merchant', 'drill-order', 'order.confirmed', '{"fixture":true}');
INSERT INTO ajolopeso.global_payment_controls (control_key, paused, updated_by)
VALUES ('payment_intake_paused', true, 'recovery-drill');
SQL

fingerprint() {
  local table
  for table in merchants orders fulfillment_grants webhook_endpoints webhook_deliveries; do
    psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY id), '')) FROM ajolopeso.$table t"
  done
  psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT control_key || ':' || paused FROM ajolopeso.global_payment_controls ORDER BY control_key"
}
before=$(fingerprint)
age-keygen -o "$tmp/identity" 2>/dev/null
export AGE_RECIPIENT AGE_IDENTITY_FILE="$tmp/identity" BACKUP_DIR="$tmp/backups"
AGE_RECIPIENT=$(age-keygen -y "$AGE_IDENTITY_FILE")
bash deploy/backup-postgres.sh
shopt -s nullglob
backups=("$BACKUP_DIR"/*.dump.age)
[[ ${#backups[@]} == 1 ]] || { printf 'Expected exactly one backup.\n' >&2; exit 1; }
backup=${backups[0]}

# Checksum files must still work after an encrypted backup is copied elsewhere.
cp -- "$backup" "$backup.sha256" "$tmp/corrupt/"
printf 'corrupt' >> "$tmp/corrupt/$(basename "$backup")"
export PGDATABASE=recovery_drill_target
if printf 'RESTORE %s/%s\n' "$PGHOST" "$PGDATABASE" | bash deploy/restore-postgres.sh "$tmp/corrupt/$(basename "$backup")" >/dev/null 2>&1; then
  printf 'Corrupt backup was unexpectedly accepted.\n' >&2; exit 1
fi
started_at=$SECONDS
printf 'RESTORE %s/%s\n' "$PGHOST" "$PGDATABASE" | bash deploy/restore-postgres.sh "$backup"
after=$(fingerprint)
[[ "$before" == "$after" ]] || { printf 'Recovered data differs from source.\n' >&2; exit 1; }
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  BEGIN
    INSERT INTO ajolopeso.fulfillment_grants SELECT * FROM ajolopeso.fulfillment_grants;
    RAISE EXCEPTION 'Duplicate fulfillment grant was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;
SQL
printf 'Recovery drill passed. Restore and reconciliation took %ss. Disposable PostgreSQL 16, TLS, encrypted backup, checksum rejection, data and uniqueness verified.\n' "$((SECONDS - started_at))"
