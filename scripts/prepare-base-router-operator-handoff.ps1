param(
  [string]$Deployer,
  [string]$Treasury,
  [string]$InvoiceManager,
  [string]$OutputDirectory,
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))

function Test-OperatorAddress([string]$Address) {
  return $Address -match '^0x[0-9a-fA-F]{40}$' -and $Address -notmatch '^0x0{40}$'
}

function Test-OutsideRepository([string]$Directory, [string]$Repository) {
  $relative = [IO.Path]::GetRelativePath($Repository, $Directory)
  return $relative -eq '..' -or $relative.StartsWith('..' + [IO.Path]::DirectorySeparatorChar) -or [IO.Path]::IsPathRooted($relative)
}

if ($SelfTest) {
  $testRoot = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) 'ajop-test-repo'))
  $outside = [IO.Path]::GetFullPath((Join-Path $testRoot '..'))
  if (-not (Test-OperatorAddress '0x1111111111111111111111111111111111111111') -or
      (Test-OperatorAddress '0x0000000000000000000000000000000000000000') -or
      (Test-OperatorAddress 'invalid') -or (Test-OutsideRepository $testRoot $testRoot) -or
      (Test-OutsideRepository (Join-Path $testRoot 'subdir') $testRoot) -or
      -not (Test-OutsideRepository $outside $testRoot)) { throw 'Handoff validation self-test failed.' }
  Write-Output 'Handoff validation self-test passed. No network requests made.'
  return
}

if (-not (Test-OperatorAddress $Deployer) -or -not (Test-OperatorAddress $Treasury) -or
    -not (Test-OperatorAddress $InvoiceManager)) { throw 'Supply explicit nonzero public addresses for all three roles.' }
if (-not $OutputDirectory -or -not [IO.Path]::IsPathRooted($OutputDirectory) -or
    -not (Test-Path -LiteralPath $OutputDirectory -PathType Container)) { throw 'Supply an existing absolute output directory outside the repository.' }
$destination = (Resolve-Path -LiteralPath $OutputDirectory).ProviderPath
# Resolve junctions and symbolic links before checking the repository boundary.
$realPaths = & node -e 'const fs=require("node:fs"); console.log(JSON.stringify(process.argv.slice(1).map(p=>fs.realpathSync.native(p))))' -- $root $destination
if ($LASTEXITCODE -ne 0) { throw 'Could not resolve repository and output paths.' }
$paths = ($realPaths -join "`n") | ConvertFrom-Json
$destination = $paths[1]
if (-not (Test-OutsideRepository $destination $paths[0])) { throw 'Drafts must be stored outside the repository.' }

$oldPrimary = $env:BASE_MAINNET_RPC_URL
$oldFallback = $env:BASE_MAINNET_RPC_FALLBACK_URL
Push-Location -LiteralPath $root
try {
  if (-not $env:BASE_MAINNET_RPC_URL) { $env:BASE_MAINNET_RPC_URL = 'https://base-rpc.publicnode.com' }
  if (-not $env:BASE_MAINNET_RPC_FALLBACK_URL) { $env:BASE_MAINNET_RPC_FALLBACK_URL = 'https://base.gateway.tenderly.co' }
  $raw = & node scripts/prepare-base-router-handoff.mjs --draft --deployer $Deployer --treasury $Treasury --manager $InvoiceManager
  if ($LASTEXITCODE -ne 0) { throw 'Draft generation failed.' }
  $draft = ($raw -join "`n") | ConvertFrom-Json
  if ($draft.authorization -or $draft.broadcast) { throw 'Unexpected draft authorization state.' }
  $name = 'base-router-draft-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [Guid]::NewGuid().ToString('N')
  $pending = Join-Path $destination ($name + '.unverified.json')
  $verified = Join-Path $destination ($name + '.json')
  $stream = [IO.File]::Open($pending, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  try {
    $writer = [IO.StreamWriter]::new($stream, [Text.UTF8Encoding]::new($false))
    try { $writer.Write(($raw -join "`n")) } finally { $writer.Dispose() }
  } finally { $stream.Dispose() }
  $result = & node scripts/verify-base-router-draft.mjs $pending
  if ($LASTEXITCODE -ne 0) { throw 'Independent verification failed. The draft remains marked unverified.' }
  $check = ($result -join "`n") | ConvertFrom-Json
  Move-Item -LiteralPath $pending -Destination $verified
  [pscustomobject]@{
    draftFile = $verified
    network = 'Base Mainnet'
    chainId = $check.providers[0].chainId
    deployer = $check.deployer
    treasury = $check.treasury
    invoiceManager = $check.invoiceManager
    predictedAddress = $check.predictedAddress
    maxTotalFeeEth = $check.maxTotalFeeEth
    expiresAt = $check.expiresAt
    authorization = $false
    broadcast = $false
  } | ConvertTo-Json
} finally {
  $env:BASE_MAINNET_RPC_URL = $oldPrimary
  $env:BASE_MAINNET_RPC_FALLBACK_URL = $oldFallback
  Pop-Location
}
