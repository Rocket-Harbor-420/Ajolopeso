[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateScript({ Test-Path -LiteralPath $_ -PathType Leaf })][string]$ArchivePath,
  [string]$ReportPath
)

$ErrorActionPreference = 'Stop'
foreach ($name in @('AJOLPESO_RESTORE_DATABASE_URL', 'AGE_IDENTITY_FILE')) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "$name must be provided by the operator's secret manager." }
}
$age = Get-Command 'age' -ErrorAction SilentlyContinue
$pgRestore = Get-Command 'pg_restore' -ErrorAction SilentlyContinue
if (-not $age) { throw 'age is required to decrypt the backup.' }
if (-not $pgRestore) { throw 'pg_restore is required; install a PostgreSQL client matching the archive/server version.' }
$dbUri = [Uri]$env:AJOLPESO_RESTORE_DATABASE_URL
$dbName = [Uri]::UnescapeDataString($dbUri.AbsolutePath.TrimStart('/'))
if ($dbUri.Scheme -notin @('postgres', 'postgresql') -or $dbUri.DnsSafeHost -notin @('localhost', '127.0.0.1', '::1') -or $dbName -notmatch '^ajolopeso_restore_[a-z0-9_]+$') {
  throw 'Restore drills are limited to loopback databases named ajolopeso_restore_<suffix>; production/staging destinations are rejected.'
}
if (-not (Test-Path -LiteralPath $env:AGE_IDENTITY_FILE -PathType Leaf)) { throw 'AGE_IDENTITY_FILE must point to the operator-controlled age identity file.' }
$archive = (Resolve-Path -LiteralPath $ArchivePath).Path
$archiveName = [IO.Path]::GetFileName($archive)
if (-not $archiveName.EndsWith('.dump.age', [StringComparison]::OrdinalIgnoreCase)) { throw 'Archive filename must end in .dump.age.' }
$baseName = $archiveName.Substring(0, $archiveName.Length - '.dump.age'.Length)
$metadataPath = Join-Path ([IO.Path]::GetDirectoryName($archive)) "$baseName.metadata.json"
if (-not (Test-Path -LiteralPath $metadataPath -PathType Leaf)) { throw 'Matching backup metadata file is required.' }
$metadata = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
$actualHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
if ($actualHash -ne $metadata.sha256) { throw 'Encrypted archive SHA-256 does not match its metadata.' }
$tempDir = Join-Path ([IO.Path]::GetTempPath()) ("ajopeso-restore-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempDir | Out-Null
$plainPath = Join-Path $tempDir 'restore.dump'
$started = [DateTimeOffset]::UtcNow
try {
  $operatorIdentity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $aclOutput = & icacls.exe $tempDir /inheritance:r /grant:r "$($operatorIdentity):(OI)(CI)F" 2>&1
  if ($LASTEXITCODE -ne 0) { throw 'Could not restrict temporary decrypted backup permissions.' }
  & $age.Source --decrypt --identity $env:AGE_IDENTITY_FILE --output $plainPath $archive
  if ($LASTEXITCODE -ne 0) { throw "age decryption failed with exit code $LASTEXITCODE." }
  $env:PGDATABASE = $env:AJOLPESO_RESTORE_DATABASE_URL
  $env:PGSSLMODE = 'disable'
  & $pgRestore.Source --clean --if-exists --no-owner --no-acl --exit-on-error $plainPath
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed with exit code $LASTEXITCODE." }
  $report = [ordered]@{
    status = 'restore-command-succeeded'
    restoredAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
    durationSeconds = [Math]::Round(([DateTimeOffset]::UtcNow - $started).TotalSeconds, 2)
    archive = [IO.Path]::GetFileName($archive)
    archiveSha256 = $actualHash
    targetDatabase = $dbName
    targetHost = $dbUri.DnsSafeHost
    targetIsLoopback = $true
    applicationReconciliation = 'not-performed; run documented post-restore order/payment checks'
  }
  if (-not $ReportPath) { $ReportPath = "$archive.restore-report.json" }
  $report | ConvertTo-Json | Set-Content -LiteralPath $ReportPath -Encoding utf8
  $report | ConvertTo-Json -Compress
} finally {
  Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item Env:PGDATABASE -ErrorAction SilentlyContinue
  Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
}
