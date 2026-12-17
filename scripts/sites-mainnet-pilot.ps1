<# Operator-controlled Base USDC pilot. This script never signs or sends a
   blockchain transaction. Run under the Windows account owning the DPAPI files.
   Prepare opens intake for one project merchant and creates a 0.01 USDC order.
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
    if (Test-Path -LiteralPath $file) { throw 'Pilot record already exists.' }
    if (-not (Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($file)) -PathType Container)) { throw 'Output directory must exist.' }
    $ready = Invoke-RestMethod "$base/readyz" -MaximumRedirection 0
    $control = Invoke-RestMethod "$base/v1/operations/payment-intake" -Headers $opsHeaders -MaximumRedirection 0
    if (-not $ready.ok -or -not $control.paused) { throw 'Service must be ready and paused.' }
    $completed = $false
    try {
      $null = Invoke-RestMethod "$base/v1/operations/payment-intake" -Method Post -Headers $opsHeaders -ContentType 'application/json' -Body '{"paused":false}' -MaximumRedirection 0
      $merchantHeaders['Idempotency-Key'] = 'operator-pilot-' + [Guid]::NewGuid().ToString()
      $body = @{ amountAtomic = '10000'; expectedPayer = $ExpectedPayer; ttlSeconds = 3600 } | ConvertTo-Json -Compress
      $order = Invoke-RestMethod "$base/v1/merchant/orders" -Method Post -Headers $merchantHeaders -ContentType 'application/json' -Body $body -MaximumRedirection 0
      if (-not $order.id -or -not $order.customerToken -or $order.recipient -ne $recipient -or $order.chainId -ne 8453) { throw 'Unexpected order response.' }
      $record = @{ orderId = $order.id; customerToken = $order.customerToken; payer = $ExpectedPayer; expiresAt = $order.expiresAt; origin = $base } | ConvertTo-Json -Compress
      $pilotSecure = ConvertTo-SecureString $record -AsPlainText -Force
      [IO.File]::WriteAllText($file, (ConvertFrom-SecureString $pilotSecure), [Text.UTF8Encoding]::new($false))
      $completed = $true
      [pscustomobject]@{ orderId = $order.id; amount = '0.01 USDC'; chainId = 8453; recipient = $recipient; payer = $ExpectedPayer; expiresAt = $order.expiresAt; encryptedRecord = $file; intakeOpenForPilot = $true } | ConvertTo-Json
    } finally {
      if (-not $completed) {
        $null = Invoke-RestMethod "$base/v1/operations/payment-intake" -Method Post -Headers $opsHeaders -ContentType 'application/json' -Body '{"paused":true}' -MaximumRedirection 0
      }
    }
    return
  }
  $pilotSecure = ConvertTo-SecureString (Get-Content -LiteralPath $file -Raw)
  $pilot = [Net.NetworkCredential]::new('', $pilotSecure).Password | ConvertFrom-Json
  if ($pilot.origin -ne $base -or $pilot.orderId -notmatch '^[0-9a-f-]{36}$' -or $pilot.customerToken -notmatch '^[A-Za-z0-9_-]{32,128}$') { throw 'Invalid pilot record.' }
  if ($Mode -eq 'OpenCheckout') {
    $control = Invoke-RestMethod "$base/v1/operations/payment-intake" -Headers $opsHeaders -MaximumRedirection 0
    if ($control.paused -or [DateTimeOffset]::Parse($pilot.expiresAt) -le [DateTimeOffset]::UtcNow) { throw 'Pilot is paused or expired.' }
    $url = "$base/pay/$($pilot.orderId)#t=$($pilot.customerToken)"
    Start-Process $url
    [pscustomobject]@{ checkoutOpened = $true; orderId = $pilot.orderId } | ConvertTo-Json
    return
  }
  $list = Invoke-RestMethod "$base/v1/merchant/orders?q=$($pilot.orderId)" -Headers $merchantHeaders -MaximumRedirection 0
  $order = @($list.orders) | Select-Object -First 1
  if (-not $order) { throw 'Pilot order not found.' }
  if ($order.status -eq 'confirmed') {
    $null = Invoke-RestMethod "$base/v1/operations/payment-intake" -Method Post -Headers $opsHeaders -ContentType 'application/json' -Body '{"paused":true}' -MaximumRedirection 0
  }
  [pscustomobject]@{ orderId = $order.id; status = $order.status; transactionHash = $order.transactionHash; confirmedBlock = $order.confirmedBlock; amountAtomic = $order.amountAtomic; recipient = $order.recipient; pausedAfterConfirmation = ($order.status -eq 'confirmed') } | ConvertTo-Json
} catch {
  throw 'Pilot operation failed. Check intake state and encrypted records before retrying. Do not resend a payment if its status is uncertain.'
} finally {
  $ops = $null; $merchantKey = $null; $pilot = $null; $opsHeaders = $null; $merchantHeaders = $null
  if ($opsSecure) { $opsSecure.Dispose() }
  if ($merchantSecure) { $merchantSecure.Dispose() }
  if ($pilotSecure) { $pilotSecure.Dispose() }
}
