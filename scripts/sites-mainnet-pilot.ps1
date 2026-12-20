<# Operator-controlled Base USDC pilot. This script never signs or sends a
   blockchain transaction. Run under the Windows account owning the DPAPI files.
   Prepare creates one scoped 0.01 USDC order while global intake stays paused.
   Requires the scoped-pilot API and migration on the target service.
   Use Pause immediately if the pilot is abandoned. #>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Prepare','OpenCheckout','Check','Pause')][string]$Mode,
  [Parameter(Mandatory)][string]$OperationsBundle,
  [Parameter(Mandatory)][string]$MerchantBundle,
  [Parameter(Mandatory)][string]$PilotFile,
  [string]$ExpectedPayer,
  [switch]$ConfirmOpenPilot
)
$ErrorActionPreference = 'Stop'
$base = 'https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site'
$recipient = '0x556cA364EA9512fca9E501349630EfF15f16B9a9'
$opsSecure = $null
$merchantSecure = $null
$pilotSecure = $null
$ops = $null
$merchantKey = $null
$pilot = $null
try {
  $bundle = Get-Content -LiteralPath $OperationsBundle -Raw | ConvertFrom-Json
  $merchant = Get-Content -LiteralPath $MerchantBundle -Raw | ConvertFrom-Json
  if ($merchant.origin -ne $base -or $merchant.recipient -ne $recipient) { throw 'Merchant mismatch.' }
  $opsSecure = ConvertTo-SecureString $bundle.OPERATIONS_BEARER_TOKEN
  $merchantSecure = ConvertTo-SecureString $merchant.apiKeyDpapi
  $ops = [Net.NetworkCredential]::new('', $opsSecure).Password
  $merchantKey = [Net.NetworkCredential]::new('', $merchantSecure).Password
  $opsHeaders = @{ Authorization = 'Bearer ' + $ops }
  $merchantHeaders = @{ Authorization = 'Bearer ' + $merchantKey }
  if ($Mode -eq 'Pause') {
    $control = Invoke-RestMethod "$base/v1/operations/payment-intake" -Method Post -Headers $opsHeaders -ContentType 'application/json' -Body '{"paused":true}' -MaximumRedirection 0
    [pscustomobject]@{ paused = $control.paused } | ConvertTo-Json
    return
  }
  $file = [IO.Path]::GetFullPath($PilotFile)
  if ($Mode -eq 'Prepare') {
    if (-not $ConfirmOpenPilot) { throw 'Explicit pilot activation required.' }
    if ($ExpectedPayer -notmatch '^0x[0-9a-fA-F]{40}$' -or $ExpectedPayer -match '^0x0{40}$' -or $ExpectedPayer -eq $recipient) { throw 'A distinct public payer address is required.' }
    $preflightText = & node (Join-Path $PSScriptRoot 'preflight-base-usdc-pilot.mjs') $ExpectedPayer
    if ($LASTEXITCODE -ne 0) { throw 'Read-only payer preflight failed.' }
    $preflight = $preflightText | ConvertFrom-Json
    if (-not $preflight.readyForWalletReview) { throw 'Payer balance or simulation is not ready.' }
    if (Test-Path -LiteralPath $file) { throw 'Pilot record already exists.' }
    if (-not (Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($file)) -PathType Container)) { throw 'Output directory must exist.' }
    $ready = Invoke-RestMethod "$base/readyz" -MaximumRedirection 0
    $control = Invoke-RestMethod "$base/v1/operations/payment-intake" -Headers $opsHeaders -MaximumRedirection 0
    if (-not $ready.ok -or -not $ready.pilotSchemaReady -or -not $control.paused -or $merchant.merchantId -notmatch '^[0-9a-f-]{36}$') { throw 'Scoped pilot service must be ready and globally paused.' }
    $completed = $false
    $order = $null
    try {
      $body = @{ merchantId = $merchant.merchantId; expectedPayer = $ExpectedPayer; requestId = [Guid]::NewGuid().ToString() } | ConvertTo-Json -Compress
      $order = Invoke-RestMethod "$base/v1/operations/pilot-orders" -Method Post -Headers $opsHeaders -ContentType 'application/json' -Body $body -MaximumRedirection 0
      if (-not $order.id -or -not $order.customerToken -or $order.recipient -ne $recipient -or $order.chainId -ne 8453) { throw 'Unexpected order response.' }
      $record = @{ orderId = $order.id; customerToken = $order.customerToken; payer = $ExpectedPayer; expiresAt = $order.expiresAt; origin = $base } | ConvertTo-Json -Compress
      $pilotSecure = ConvertTo-SecureString $record -AsPlainText -Force
      [IO.File]::WriteAllText($file, (ConvertFrom-SecureString $pilotSecure), [Text.UTF8Encoding]::new($false))
      $completed = $true
      [pscustomobject]@{ orderId = $order.id; amount = '0.01 USDC'; chainId = 8453; recipient = $recipient; payer = $ExpectedPayer; expiresAt = $order.expiresAt; encryptedRecord = $file; globalIntakePaused = $true } | ConvertTo-Json
    } finally {
      if (-not $completed -and $order.id) {
        $null = Invoke-RestMethod "$base/v1/operations/pilot-orders/$($order.id)/close" -Method Post -Headers $opsHeaders -MaximumRedirection 0
      }
    }
    return
  }
  $pilotSecure = ConvertTo-SecureString (Get-Content -LiteralPath $file -Raw)
  $pilot = [Net.NetworkCredential]::new('', $pilotSecure).Password | ConvertFrom-Json
  if ($pilot.origin -ne $base -or $pilot.orderId -notmatch '^[0-9a-f-]{36}$' -or $pilot.customerToken -notmatch '^[A-Za-z0-9_-]{32,128}$') { throw 'Invalid pilot record.' }
  if ($Mode -eq 'OpenCheckout') {
    $control = Invoke-RestMethod "$base/v1/operations/payment-intake" -Headers $opsHeaders -MaximumRedirection 0
    $checkout = Invoke-RestMethod "$base/v1/public/orders/$($pilot.orderId)" -Headers @{ Authorization = 'Bearer ' + $pilot.customerToken } -MaximumRedirection 0
    if (-not $control.paused -or $checkout.paymentsPaused -or [DateTimeOffset]::Parse($pilot.expiresAt) -le [DateTimeOffset]::UtcNow) { throw 'Scoped pilot is paused or expired.' }
    $url = "$base/pay/$($pilot.orderId)#t=$($pilot.customerToken)"
    Start-Process $url
    [pscustomobject]@{ checkoutOpened = $true; orderId = $pilot.orderId } | ConvertTo-Json
    return
  }
  $list = Invoke-RestMethod "$base/v1/merchant/orders?q=$($pilot.orderId)" -Headers $merchantHeaders -MaximumRedirection 0
  $matches = @($list.orders | Where-Object { $_.id -eq $pilot.orderId })
  if ($matches.Count -ne 1) { throw 'Exact pilot order not found.' }
  $order = $matches[0]
  $settlement = $null
  if ($order.status -eq 'confirmed') {
    $null = Invoke-RestMethod "$base/v1/operations/pilot-orders/$($pilot.orderId)/close" -Method Post -Headers $opsHeaders -MaximumRedirection 0
    $export = Invoke-RestMethod "$base/v1/merchant/orders/export.json?q=$($pilot.orderId)&limit=2" -Headers $merchantHeaders -MaximumRedirection 0
    $records = @($export.orders | Where-Object { $_.id -eq $pilot.orderId })
    if ($records.Count -ne 1) { throw 'Exact exported pilot order not found.' }
    $inputRecord = @{ order = $records[0]; expectedPayer = $pilot.payer } | ConvertTo-Json -Depth 8 -Compress
    $proof = $inputRecord | & node (Join-Path $PSScriptRoot 'verify-base-pilot-settlement.mjs') --stdin
    if ($LASTEXITCODE -ne 0) { throw 'Independent finalized settlement verification failed.' }
    $settlement = ($proof -join "`n") | ConvertFrom-Json
  }
  [pscustomobject]@{ orderId = $order.id; status = $order.status; transactionHash = $order.transactionHash; confirmedBlock = $order.confirmedBlock; amountAtomic = $order.amountAtomic; recipient = $order.recipient; pilotClosedAfterConfirmation = ($order.status -eq 'confirmed'); settlementEvidence = $settlement } | ConvertTo-Json -Depth 8
} catch {
  throw 'Pilot operation failed. Check intake state and encrypted records before retrying. Do not resend a payment if its status is uncertain.'
} finally {
  $ops = $null; $merchantKey = $null; $pilot = $null; $opsHeaders = $null; $merchantHeaders = $null
  if ($opsSecure) { $opsSecure.Dispose() }
  if ($merchantSecure) { $merchantSecure.Dispose() }
  if ($pilotSecure) { $pilotSecure.Dispose() }
}
