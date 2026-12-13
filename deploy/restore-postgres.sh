#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -ne 1 || -z "${1:-}" ]]; then
  printf 'Usage: AGE_IDENTITY_FILE=/secure/age-key ./deploy/restore-postgres.sh /secure/backup.dump.age\n' >&2
  exit 2
fi
required=(PGHOST PGPORT PGDATABASE PGUSER PGPASSFILE PGSSLROOTCERT AGE_IDENTITY_FILE)
for name in "${required[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    printf 'Missing required setting: %s\n' "$name" >&2
    exit 2
  fi
done
for command_name in age pg_restore sha256sum; do
  command -v "$command_name" >/dev/null 2>&1 || {
    printf 'Required command is unavailable: %s\n' "$command_name" >&2
    exit 2
  }
done

backup=$1
[[ -r "$backup" ]] || { printf 'Encrypted backup is not readable.\n' >&2; exit 2; }
[[ -r "$AGE_IDENTITY_FILE" ]] || { printf 'AGE_IDENTITY_FILE is not readable.\n' >&2; exit 2; }
[[ -r "$PGPASSFILE" ]] || { printf 'PGPASSFILE is not readable.\n' >&2; exit 2; }
[[ -r "$PGSSLROOTCERT" ]] || { printf 'PGSSLROOTCERT is not readable.\n' >&2; exit 2; }
pass_mode=$(stat -c '%a' "$PGPASSFILE")
[[ "$pass_mode" == 600 || "$pass_mode" == 400 ]] || {
  printf 'PGPASSFILE must have mode 0600 or 0400.\n' >&2
  exit 2
}

export PGSSLMODE=verify-full
[[ -f "${backup}.sha256" ]] || { printf 'Backup checksum file is missing.\n' >&2; exit 2; }
(cd -- "$(dirname -- "$backup")" && sha256sum --check --status "$(basename -- "$backup").sha256") || {
  printf 'Backup checksum verification failed.\n' >&2
  exit 2
}

printf 'Target: %s:%s/%s.\n' "$PGHOST" "$PGPORT" "$PGDATABASE"
printf 'This restore replaces database objects. Use a new empty recovery database whenever possible.\n'
read -r -p "Type RESTORE ${PGHOST}/${PGDATABASE} to continue: " confirmation
[[ "$confirmation" == "RESTORE ${PGHOST}/${PGDATABASE}" ]] || {
  printf 'Restore cancelled.\n' >&2
  exit 1
}

age --decrypt --identity "$AGE_IDENTITY_FILE" "$backup" \
  | pg_restore --exit-on-error --clean --if-exists --no-owner --no-acl --dbname="$PGDATABASE"
printf 'Restore stream completed. Run application-specific reconciliation and readiness checks before service use.\n'
