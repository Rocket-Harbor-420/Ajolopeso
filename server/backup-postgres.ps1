[CmdletBinding()]
param(
  [ValidateRange(0, 365)][int]$RetentionDays = 0
)

$ErrorActionPreference = 'Stop'
foreach ($name in @('DATABASE_URL', 'PGSSLROOTCERT', 'AJOLPESO_BACKUP_DIR', 'AJOLPESO_BACKUP_AGE_RECIPIENT')) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "$name must be provided by the deployment secret/configuration manager." }
}
$pgDump = Get-Command 'pg_dump' -ErrorAction SilentlyContinue
$age = Get-Command 'age' -ErrorAction SilentlyContinue
if (-not $pgDump) { throw 'pg_dump is required; install a PostgreSQL client matching the deployed server version.' }
if (-not $age) { throw 'age is required; encrypted archives are mandatory.' }
if ($env:AJOLPESO_BACKUP_AGE_RECIPIENT -notmatch '^age1[0-9a-z]{20,}$') { throw 'AJOLPESO_BACKUP_AGE_RECIPIENT must be a public age recipient.' }
$databaseUri = [Uri]$env:DATABASE_URL
if ($databaseUri.Scheme -notin @('postgres', 'postgresql')) { throw 'DATABASE_URL must use a PostgreSQL URI.' }
$databaseQuery = [Uri]::UnescapeDataString($databaseUri.Query.TrimStart('?'))
if ($databaseQuery -match '(?i)(?:^|&)sslmode=(?!verify-full(?:&|$))[^&]+') { throw 'DATABASE_URL sslmode must be omitted or verify-full; TLS downgrade is rejected.' }
if (-not (Test-Path -LiteralPath $env:PGSSLROOTCERT -PathType Leaf)) { throw 'PGSSLROOTCERT must point to the trusted PostgreSQL CA certificate.' }

$backupRoot = [IO.Path]::GetFullPath($env:AJOLPESO_BACKUP_DIR)
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if ($backupRoot.StartsWith($workspace, [StringComparison]::OrdinalIgnoreCase)) { throw 'Backup directory must be outside the repository workspace.' }
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
$stamp = [DateTimeOffset]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$baseName = "ajolopeso-postgres-$stamp"
$archivePath = Join-Path $backupRoot "$baseName.dump.age"
$metadataPath = Join-Path $backupRoot "$baseName.metadata.json"
$tempDir = Join-Path ([IO.Path]::GetTempPath()) ("ajopeso-backup-" + [guid]::NewGuid().ToString('N'))
$completed = $false
New-Item -ItemType Directory -Path $tempDir | Out-Null
$plainPath = Join-Path $tempDir "$baseName.dump"
try {
  $operatorIdentity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $aclOutput = & icacls.exe $tempDir /inheritance:r /grant:r "$($operatorIdentity):(OI)(CI)F" 2>&1
  if ($LASTEXITCODE -ne 0) { throw 'Could not restrict temporary plaintext backup permissions.' }
  $env:PGDATABASE = $env:DATABASE_URL
  $env:PGSSLMODE = 'verify-full'
  & $pgDump.Source --format=custom --no-owner --no-acl --file=$plainPath
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE." }
  if (-not (Test-Path -LiteralPath $plainPath -PathType Leaf) -or (Get-Item -LiteralPath $plainPath).Length -lt 1) { throw 'pg_dump returned success without a non-empty archive.' }
  & $age.Source --encrypt --recipient $env:AJOLPESO_BACKUP_AGE_RECIPIENT --output $archivePath $plainPath
  if ($LASTEXITCODE -ne 0) { throw "age encryption failed with exit code $LASTEXITCODE." }
  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archivePath).Hash.ToLowerInvariant()
  $metadata = [ordered]@{
    createdAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
    archive = [IO.Path]::GetFileName($archivePath)
    sha256 = $hash
    encryptedWith = 'age'
    retentionDays = if ($RetentionDays -eq 0) { $null } else { $RetentionDays }
    databaseConnectionRecorded = $false
    plaintextDeleted = $true
  }
  $metadata | ConvertTo-Json | Set-Content -LiteralPath $metadataPath -Encoding utf8
  $completed = $true
  if ($RetentionDays -gt 0) {
    $cutoff = [DateTime]::UtcNow.AddDays(-$RetentionDays)
    Get-ChildItem -LiteralPath $backupRoot -Filter 'ajolopeso-postgres-*.dump.age' -File |
      Where-Object { $_.LastWriteTimeUtc -lt $cutoff } | Remove-Item -Force
    Get-ChildItem -LiteralPath $backupRoot -Filter 'ajolopeso-postgres-*.metadata.json' -File |
      Where-Object { $_.LastWriteTimeUtc -lt $cutoff } | Remove-Item -Force
  }
  [pscustomobject]@{ archive = $archivePath; sha256 = $hash; encrypted = $true; metadata = $metadataPath } | ConvertTo-Json -Compress
} finally {
  if (-not $completed) { Remove-Item -LiteralPath $archivePath, $metadataPath -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item Env:PGDATABASE -ErrorAction SilentlyContinue
  Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
}
