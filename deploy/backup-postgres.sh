#!/usr/bin/env bash
set -Eeuo pipefail

required=(PGHOST PGPORT PGDATABASE PGUSER PGPASSFILE PGSSLROOTCERT AGE_RECIPIENT)
for name in "${required[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    printf 'Missing required setting: %s\n' "$name" >&2
    exit 2
  fi
done

for command_name in pg_dump pg_restore age sha256sum; do
  command -v "$command_name" >/dev/null 2>&1 || {
    printf 'Required command is unavailable: %s\n' "$command_name" >&2
    exit 2
  }
done

[[ -r "$PGPASSFILE" ]] || { printf 'PGPASSFILE is not readable.\n' >&2; exit 2; }
[[ -r "$PGSSLROOTCERT" ]] || { printf 'PGSSLROOTCERT is not readable.\n' >&2; exit 2; }
pass_mode=$(stat -c '%a' "$PGPASSFILE")
[[ "$pass_mode" == 600 || "$pass_mode" == 400 ]] || {
  printf 'PGPASSFILE must have mode 0600 or 0400.\n' >&2
  exit 2
}

export PGSSLMODE=verify-full
backup_dir=${BACKUP_DIR:-/var/backups/ajolopeso}
umask 077
mkdir -p -- "$backup_dir"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target="$backup_dir/ajolopeso-${PGDATABASE}-${stamp}.dump.age"
temporary="$target.tmp"
[[ ! -e "$target" && ! -e "$temporary" ]] || { printf 'Backup target already exists.\n' >&2; exit 2; }
trap 'rm -f -- "$temporary"' EXIT

pg_dump --format=custom --no-owner --no-acl \
  | age --encrypt --recipient "$AGE_RECIPIENT" --output "$temporary"
if [[ -n "${AGE_IDENTITY_FILE:-}" ]]; then
  [[ -r "$AGE_IDENTITY_FILE" ]] || { printf 'AGE_IDENTITY_FILE is not readable.\n' >&2; exit 2; }
  # pg_restore can stop after reading the table of contents. Drain the rest so
  # age authenticates the entire stream and does not receive SIGPIPE.
  age --decrypt --identity "$AGE_IDENTITY_FILE" "$temporary" | { pg_restore --list >/dev/null && cat >/dev/null; }
fi
mv -- "$temporary" "$target"
(cd -- "$backup_dir" && sha256sum "$(basename "$target")" > "$(basename "$target").sha256")
if [[ -n "${AGE_IDENTITY_FILE:-}" ]]; then
  printf 'Encrypted database backup created and archive-validated: %s\n' "$target"
else
  printf 'Encrypted database backup created; archive validation requires a separate recovery drill: %s\n' "$target"
fi
