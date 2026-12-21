#requires -Version 7.2
<# Verify an existing encrypted backup using a current-user DPAPI bundle.
   No network request is made and no decrypted backup is written to disk. #>
[CmdletBinding()]
param([Parameter(Mandatory)][string]$BundleFile, [Parameter(Mandatory)][string]$BackupFile)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Windows DPAPI is required.' }
$backup = (Resolve-Path -LiteralPath $BackupFile).ProviderPath
$bundle = Get-Content -LiteralPath $BundleFile -Raw | ConvertFrom-Json
$secure = ConvertTo-SecureString $bundle.BACKUP_ENCRYPTION_KEY
$key = [Net.NetworkCredential]::new('', $secure).Password
$process = $null
try {
  $start = [Diagnostics.ProcessStartInfo]::new('node')
  $start.UseShellExecute = $false; $start.RedirectStandardInput = $true
  $start.RedirectStandardOutput = $true; $start.RedirectStandardError = $true
  $start.ArgumentList.Add((Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../cloudflare/merchant-api-base-usdc/scripts/restore-backup-drill.mjs')).ProviderPath)
  $start.ArgumentList.Add($backup)
  $process = [Diagnostics.Process]::Start($start)
  $process.StandardInput.WriteLine($key); $process.StandardInput.Close()
  $output = $process.StandardOutput.ReadToEnd(); $null = $process.StandardError.ReadToEnd(); $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw 'Isolated backup restoration failed.' }
  $result = $output | ConvertFrom-Json
  if (-not $result.restored -or -not $result.isolated -or -not $result.atomicBaselineVerified -or -not $result.currentCommercialCoverage -or -not $result.productionCoverage -or -not $result.integrity.sharedRegistry) {
    throw 'Production recovery integrity checks failed.'
  }
  [pscustomobject]@{ observedAt = [DateTime]::UtcNow.ToString('o'); backupSha256 = (Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash.ToLowerInvariant(); restore = $result; networkUsed = $false; independentOperatorRecoveryVerified = $false } | ConvertTo-Json -Depth 8
} finally {
  $key = $null; $bundle = $null; $output = $null; $secure.Dispose(); if ($process) { $process.Dispose() }
}
