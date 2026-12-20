#requires -Version 7.2
<#
Operator-run Windows recovery. Export creates a portable encrypted envelope.
Import creates a new current-user DPAPI bundle. Neither mode contacts a service.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Export','Import')][string]$Mode,
  [Parameter(Mandatory)][string]$InputFile,
  [Parameter(Mandatory)][string]$OutputFile
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Run this helper under PowerShell 7 on Windows.' }
$keys = @('OPERATIONS_BEARER_TOKEN','CUSTOMER_TOKEN_HMAC_SECRET','RATE_LIMIT_HMAC_SECRET','BACKUP_ENCRYPTION_KEY')
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
if (-not [IO.Path]::IsPathRooted($OutputFile)) { throw 'Use an absolute output path outside the repository.' }
$parent = (Resolve-Path -LiteralPath ([IO.Path]::GetDirectoryName($OutputFile))).ProviderPath
$destination = Join-Path $parent ([IO.Path]::GetFileName($OutputFile))
# Resolve directory links before checking the repository boundary.
$real = & node -e 'const fs=require("node:fs");console.log(JSON.stringify(process.argv.slice(1).map(p=>fs.realpathSync.native(p))))' -- $repo $parent
if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve output directory.' }
$real = ($real -join "`n") | ConvertFrom-Json
$relative = [IO.Path]::GetRelativePath($real[0], $real[1])
if ($relative -eq '.' -or ($relative -ne '..' -and -not $relative.StartsWith('..' + [IO.Path]::DirectorySeparatorChar) -and -not [IO.Path]::IsPathRooted($relative))) {
  throw 'Recovery output must be outside the repository.'
}
if (Test-Path -LiteralPath $destination) { throw 'Output already exists. Choose a new file.' }
$passSecure = $null; $confirmSecure = $null; $pass = $null; $payload = $null; $result = $null; $process = $null
try {
  $passSecure = Read-Host 'Recovery passphrase (at least 16 characters)' -AsSecureString
  $pass = [Net.NetworkCredential]::new('', $passSecure).Password
  if ($Mode -eq 'Export') {
    $confirmSecure = Read-Host 'Repeat recovery passphrase' -AsSecureString
    if ($pass -cne [Net.NetworkCredential]::new('', $confirmSecure).Password) { throw 'Passphrases differ.' }
    $bundle = Get-Content -LiteralPath $InputFile -Raw | ConvertFrom-Json -AsHashtable
    if ($bundle.Count -ne $keys.Count) { throw 'Unexpected DPAPI bundle.' }
    $secrets = @{}
    foreach ($name in $keys) {
      if (-not $bundle.Contains($name)) { throw 'Missing DPAPI field.' }
      $secure = ConvertTo-SecureString $bundle[$name]
      try { $secrets[$name] = [Net.NetworkCredential]::new('', $secure).Password } finally { $secure.Dispose() }
    }
    $payload = @{ passphrase = $pass; secrets = $secrets } | ConvertTo-Json -Compress
    $operation = 'seal'
  } else {
    $envelope = Get-Content -LiteralPath $InputFile -Raw | ConvertFrom-Json -AsHashtable
    $payload = @{ passphrase = $pass; envelope = $envelope } | ConvertTo-Json -Compress
    $operation = 'open'
  }
  $start = [Diagnostics.ProcessStartInfo]::new('node')
  $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $start.RedirectStandardOutput = $true; $start.RedirectStandardError = $true
  $start.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
  $start.StandardOutputEncoding = [Text.UTF8Encoding]::new($false)
  $start.ArgumentList.Add((Join-Path $PSScriptRoot 'portable-merchant-recovery.mjs'))
  $start.ArgumentList.Add($operation)
  $process = [Diagnostics.Process]::Start($start)
  $process.StandardInput.Write($payload); $process.StandardInput.Close()
  $result = $process.StandardOutput.ReadToEnd(); $null = $process.StandardError.ReadToEnd(); $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw 'Recovery authentication or validation failed.' }
  if ($Mode -eq 'Import') {
    $plain = $result | ConvertFrom-Json -AsHashtable
    $protected = @{}
    foreach ($name in $keys) {
      $secure = ConvertTo-SecureString $plain[$name] -AsPlainText -Force
      try { $protected[$name] = ConvertFrom-SecureString $secure } finally { $secure.Dispose() }
    }
    $result = $protected | ConvertTo-Json -Compress
  }
  $stream = [IO.File]::Open($destination, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  try { $bytes = [Text.UTF8Encoding]::new($false).GetBytes($result); $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
  [pscustomobject]@{ mode = $Mode; output = $destination; encrypted = $true; networkUsed = $false }
} finally {
  $pass = $null; $payload = $null; $result = $null; $plain = $null; $secrets = $null; $bundle = $null
  if ($passSecure) { $passSecure.Dispose() }; if ($confirmSecure) { $confirmSecure.Dispose() }; if ($process) { $process.Dispose() }
}
