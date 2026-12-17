[CmdletBinding()]
param([Parameter(Mandatory)][string]$LogFile)
$ErrorActionPreference = 'Stop'
$endpoint = 'https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz'
$log = [IO.Path]::GetFullPath($LogFile)
$dir = [IO.Path]::GetDirectoryName($log)
if (-not [IO.Directory]::Exists($dir)) { throw 'Log directory must exist.' }
$record = [ordered]@{ timestamp = [DateTimeOffset]::UtcNow.ToString('o'); healthy = $false; intakeOpen = $null; rpcHealthy = $null; error = $null }
try {
  $r = Invoke-RestMethod -Uri $endpoint -TimeoutSec 25 -MaximumRedirection 0
  $record.healthy = ($r.ok -eq $true -and $r.chainId -eq 8453 -and $r.rpcEndpointsHealthy -ge 2 -and $r.databaseHealthy -eq $true -and $r.paymentControlHealthy -eq $true)
  $record.intakeOpen = [bool]$r.paymentIntakeOpen
  $record.rpcHealthy = $r.rpcEndpointsHealthy
  if (-not $record.healthy) { $record.error = 'Readiness conditions failed' }
} catch {
  $record.error = 'Readiness endpoint unavailable or invalid'
}
if ([IO.File]::Exists($log) -and ([IO.FileInfo]::new($log)).Length -ge 1048576) {
  $old = $log + '.previous'
  if ([IO.File]::Exists($old)) { [IO.File]::Delete($old) }
  [IO.File]::Move($log, $old)
}
[IO.File]::AppendAllText($log, (($record | ConvertTo-Json -Compress) + [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
if (-not $record.healthy) { exit 1 }
exit 0
