#requires -Version 7.2
# Synthetic, current-user DPAPI round trip. No production secrets or network.
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This self-test requires Windows DPAPI.' }
function Read-Host { param([string]$Prompt, [switch]$AsSecureString)
  if (-not $AsSecureString) { throw 'Expected secure prompt.' }
  ConvertTo-SecureString 'synthetic-self-test-passphrase' -AsPlainText -Force
}
$root = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ('ajop-recovery-test-' + [Guid]::NewGuid().ToString('N'))))
$temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
if (-not $root.StartsWith($temp, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected temporary path.' }
[IO.Directory]::CreateDirectory($root) | Out-Null
$inputPath = Join-Path $root 'synthetic.dpapi.json'; $envelope = Join-Path $root 'portable.json'; $outputPath = Join-Path $root 'restored.dpapi.json'
try {
  $keys = @('OPERATIONS_BEARER_TOKEN','CUSTOMER_TOKEN_HMAC_SECRET','RATE_LIMIT_HMAC_SECRET','BACKUP_ENCRYPTION_KEY')
  $bundle = @{}; $expected = @{}
  foreach ($name in $keys) {
    $value = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).TrimEnd('=').Replace('+','-').Replace('/','_')
    $expected[$name] = $value; $secure = ConvertTo-SecureString $value -AsPlainText -Force
    try { $bundle[$name] = ConvertFrom-SecureString $secure } finally { $secure.Dispose() }
  }
  [IO.File]::WriteAllText($inputPath, ($bundle | ConvertTo-Json -Compress))
  $null = & (Join-Path $PSScriptRoot 'portable-merchant-recovery.ps1') -Mode Export -InputFile $inputPath -OutputFile $envelope
  $null = & (Join-Path $PSScriptRoot 'portable-merchant-recovery.ps1') -Mode Import -InputFile $envelope -OutputFile $outputPath
  $restored = Get-Content -Raw $outputPath | ConvertFrom-Json -AsHashtable
  foreach ($name in $keys) {
    $secure = ConvertTo-SecureString $restored[$name]
    try { if ([Net.NetworkCredential]::new('', $secure).Password -cne $expected[$name]) { throw 'Synthetic recovery mismatch.' } }
    finally { $secure.Dispose() }
  }
  Write-Output 'Synthetic portable recovery and DPAPI import passed.'
} finally {
  foreach ($file in @($inputPath, $envelope, $outputPath)) { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file } }
  [IO.Directory]::Delete($root, $false)
  $expected = $null; $bundle = $null
}
