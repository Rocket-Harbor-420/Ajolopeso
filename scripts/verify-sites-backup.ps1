<# Create and verify one encrypted Sites backup using an operator-owned Windows DPAPI bundle.
   The restore runs only in an isolated in-memory SQLite database. No plaintext is written. #>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Origin,
  [Parameter(Mandatory)][string]$OperationsBundle,
  [Parameter(Mandatory)][string]$EncryptedFile,
  [Parameter(Mandatory)][string]$RestoreScript
)
$ErrorActionPreference = 'Stop'
$uri = [Uri]$Origin
if ($uri.GetLeftPart([UriPartial]::Authority) -ne 'https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site') { throw 'Unexpected service origin.' }
if ($uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/') { throw 'A clean HTTPS origin is required.' }
$file = [IO.Path]::GetFullPath($EncryptedFile)
$restore = (Resolve-Path -LiteralPath $RestoreScript).Path
if (Test-Path -LiteralPath $file) { throw 'Encrypted backup file already exists.' }
if (-not (Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($file)) -PathType Container)) { throw 'Output directory must exist.' }
$bundle = Get-Content -LiteralPath $OperationsBundle -Raw | ConvertFrom-Json
$opsSecure = ConvertTo-SecureString $bundle.OPERATIONS_BEARER_TOKEN
$keySecure = ConvertTo-SecureString $bundle.BACKUP_ENCRYPTION_KEY
$token = [Net.NetworkCredential]::new('', $opsSecure).Password
$key = [Net.NetworkCredential]::new('', $keySecure).Password
try {
  $base = $uri.GetLeftPart([UriPartial]::Authority)
  $headers = @{ Authorization = 'Bearer ' + $token }
  $backup = Invoke-RestMethod -Uri "$base/v1/operations/backups" -Method Post -Headers $headers -MaximumRedirection 0 -TimeoutSec 60
  if ($backup.encrypted -ne $true -or -not $backup.objectKey) { throw 'Invalid backup response.' }
  $keyPath = [Uri]::EscapeDataString([string]$backup.objectKey)
  Invoke-WebRequest -Uri "$base/v1/operations/backups/download?key=$keyPath" -Headers $headers -MaximumRedirection 0 -TimeoutSec 60 -OutFile $file
  $start = [Diagnostics.ProcessStartInfo]::new('node')
  $start.UseShellExecute = $false
  $start.RedirectStandardInput = $true
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  $start.ArgumentList.Add($restore)
  $start.ArgumentList.Add($file)
  $process = [Diagnostics.Process]::Start($start)
  try {
    $process.StandardInput.WriteLine($key)
    $process.StandardInput.Close()
    $resultText = $process.StandardOutput.ReadToEnd()
    $null = $process.StandardError.ReadToEnd()
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw 'Isolated restore failed.' }
    $result = $resultText | ConvertFrom-Json
    if ($result.restored -ne $true -or $result.isolated -ne $true -or -not $result.atomicBaselineVerified -or -not $result.currentCommercialCoverage -or -not $result.productionCoverage -or -not $result.integrity.sharedRegistry) { throw 'Invalid production restore result.' }
    [pscustomobject]@{ objectKey = $backup.objectKey; encryptedFile = $file; restore = $result } | ConvertTo-Json -Depth 6
  } finally { $process.Dispose() }
} catch { throw 'Backup or isolated restoration did not complete. Inspect the encrypted file and remote backup list before retrying.' }
finally { $token = $null; $key = $null; $headers = $null; $opsSecure.Dispose(); $keySecure.Dispose() }
