<# Provision one merchant on the Sites Worker. Run under the Windows account that owns the DPAPI bundle.
   The API key is encrypted immediately with Windows DPAPI and is never printed. #>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Origin,
  [Parameter(Mandatory)][string]$OperationsBundle,
  [Parameter(Mandatory)][string]$OutputFile,
  [Parameter(Mandatory)][string]$MerchantName,
  [Parameter(Mandatory)][string]$Recipient,
  [switch]$ConfirmProvision
)
$ErrorActionPreference = 'Stop'
if (-not $ConfirmProvision) { throw 'Specify -ConfirmProvision after checking the recipient and service origin.' }
$uri = [Uri]$Origin
if ($uri.GetLeftPart([UriPartial]::Authority) -ne 'https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site') { throw 'Unexpected service origin.' }
if ($uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/') { throw 'A clean HTTPS origin is required.' }
if ($Recipient -notmatch '^0x[0-9a-fA-F]{40}$' -or $Recipient -match '^0x0{40}$') { throw 'Invalid recipient.' }
if ($MerchantName.Trim().Length -lt 2 -or $MerchantName.Trim().Length -gt 120) { throw 'Invalid merchant name.' }
$output = [IO.Path]::GetFullPath($OutputFile)
if (Test-Path -LiteralPath $output) { throw 'Output already exists. Do not provision again.' }
if (-not (Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($output)) -PathType Container)) { throw 'Output directory must already exist.' }
$bundle = Get-Content -LiteralPath $OperationsBundle -Raw | ConvertFrom-Json
$secure = ConvertTo-SecureString $bundle.OPERATIONS_BEARER_TOKEN
$token = [Net.NetworkCredential]::new('', $secure).Password
try {
  $headers = @{ Authorization = 'Bearer ' + $token }
  $base = $uri.GetLeftPart([UriPartial]::Authority)
  $control = Invoke-RestMethod -Uri "$base/v1/operations/payment-intake" -Headers $headers -MaximumRedirection 0 -TimeoutSec 30
  if ($control.paused -ne $true) { throw 'Provisioning requires intake to be paused.' }
  $body = @{ name = $MerchantName.Trim(); recipient = $Recipient; allowedOrigins = @() } | ConvertTo-Json -Compress
  $created = Invoke-RestMethod -Uri "$base/v1/operations/merchants" -Method Post -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 30
  if (-not $created.merchant.id -or $created.apiKey -notmatch '^[A-Za-z0-9_-]{32,128}$') { throw 'Unexpected provisioning response. Inspect merchant records before retrying.' }
  $key = ConvertTo-SecureString $created.apiKey -AsPlainText -Force
  try {
    $record = @{ merchantId = $created.merchant.id; recipient = $created.merchant.recipient; origin = $base;
      createdUtc = [DateTime]::UtcNow.ToString('o'); apiKeyDpapi = ConvertFrom-SecureString $key } | ConvertTo-Json
    [IO.File]::WriteAllText($output, $record, [Text.UTF8Encoding]::new($false))
  } catch { throw "Merchant $($created.merchant.id) was created but encrypted storage failed. Rotate its key before use." }
  finally { $key.Dispose() }
  [pscustomobject]@{ merchantId = $created.merchant.id; recipient = $created.merchant.recipient; encryptedRecord = $output; intakePaused = $true } | ConvertTo-Json
} catch {
  # Never print HTTP response bodies or credentials. A timeout after POST may have created a merchant.
  throw 'Provisioning did not complete. Inspect live merchant records and the encrypted output before retrying.'
} finally { $token = $null; $headers = $null; $created = $null; $secure.Dispose() }
