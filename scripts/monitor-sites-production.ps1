[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$LogFile,
  [switch]$TestNotification
)
$ErrorActionPreference = 'Stop'
$endpoint = 'https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz'
$log = [IO.Path]::GetFullPath($LogFile)
$dir = [IO.Path]::GetDirectoryName($log)
if (-not [IO.Directory]::Exists($dir)) { throw 'Log directory must exist.' }

function Show-AjolopesoHealthNotification([string]$message) {
  $icon = $null
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $icon = [System.Windows.Forms.NotifyIcon]::new()
    $icon.Icon = [System.Drawing.SystemIcons]::Information
    $icon.Visible = $true
    $icon.ShowBalloonTip(5000, 'Ajolopeso · salud de pagos', $message, [System.Windows.Forms.ToolTipIcon]::Info)
    Start-Sleep -Seconds 5
    return $true
  } catch { return $false }
  finally { if ($icon) { $icon.Dispose() } }
}
if ($TestNotification) {
  if (-not (Show-AjolopesoHealthNotification 'Prueba de notificación del monitor local.')) { exit 2 }
  exit 0
}
$previous = $null
if ([IO.File]::Exists($log)) {
  try { $previous = (Get-Content -LiteralPath $log -Tail 1 | ConvertFrom-Json).healthy } catch { $previous = $null }
}
$record = [ordered]@{ timestamp = [DateTimeOffset]::UtcNow.ToString('o'); healthy = $false; intakeOpen = $null; rpcHealthy = $null; error = $null; notification = 'not-needed' }
try {
  $r = Invoke-RestMethod -Uri $endpoint -TimeoutSec 25 -MaximumRedirection 0
  $record.healthy = ($r.ok -eq $true -and $r.chainId -eq 8453 -and $r.rpcEndpointsHealthy -ge 2 -and $r.databaseHealthy -eq $true -and $r.paymentControlHealthy -eq $true)
  $record.intakeOpen = [bool]$r.paymentIntakeOpen
  $record.rpcHealthy = $r.rpcEndpointsHealthy
  if (-not $record.healthy) { $record.error = 'Readiness conditions failed' }
} catch {
  $record.error = 'Readiness endpoint unavailable or invalid'
}
if (($record.healthy -eq $false -and $previous -ne $false) -or ($record.healthy -eq $true -and $previous -eq $false)) {
  $message = if ($record.healthy) { 'El servicio recuperó su estado saludable.' } else { 'Falló la comprobación de salud. Revisa el registro local.' }
  $record.notification = if (Show-AjolopesoHealthNotification $message) { 'requested' } else { 'failed' }
}
if ([IO.File]::Exists($log) -and ([IO.FileInfo]::new($log)).Length -ge 1048576) {
  $old = $log + '.previous'
  if ([IO.File]::Exists($old)) { [IO.File]::Delete($old) }
  [IO.File]::Move($log, $old)
}
[IO.File]::AppendAllText($log, (($record | ConvertTo-Json -Compress) + [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
if (-not $record.healthy) { exit 1 }
exit 0
