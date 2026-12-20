#requires -Version 7.2
$ErrorActionPreference = 'Stop'
$wrapper = Join-Path $PSScriptRoot 'dispatch-sites-webhooks-with-hosted-fallback.ps1'
$root = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$dir = Join-Path $root ('ajolopeso-webhook-test-' + [guid]::NewGuid().ToString('N'))
if ([IO.Path]::GetDirectoryName($dir) -ne $root.TrimEnd([IO.Path]::DirectorySeparatorChar)) { throw 'Invalid test directory.' }
[IO.Directory]::CreateDirectory($dir) | Out-Null
try {
  $fake = Join-Path $dir 'dispatch.ps1'
  $marker = Join-Path $dir 'marker'
  [IO.File]::WriteAllText($fake, 'param($CredentialFile,$LogFile); [IO.File]::WriteAllText($LogFile,"called"); exit 0')
  function Invoke-RestMethod {
    if ($global:ajopWebhookTestFailure) { throw 'Unavailable' }
    return @{ workflow_runs = @(@{ event='schedule'; conclusion='success'; updated_at=$global:ajopWebhookTestTime }) }
  }
  foreach ($case in @('fresh','stale','unavailable','future')) {
    if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker }
    $global:ajopWebhookTestFailure = $case -eq 'unavailable'
    $global:ajopWebhookTestTime = switch ($case) {
      'fresh' { [DateTimeOffset]::UtcNow.AddMinutes(-2).ToString('o') }
      'future' { [DateTimeOffset]::UtcNow.AddMinutes(2).ToString('o') }
      default { [DateTimeOffset]::UtcNow.AddMinutes(-20).ToString('o') }
    }
    & $wrapper -CredentialFile 'synthetic' -LogFile $marker -DispatchScript $fake
    if ($LASTEXITCODE -ne 0 -or (Test-Path -LiteralPath $marker) -ne ($case -ne 'fresh')) { throw "Failed case $case (exit=$LASTEXITCODE, called=$(Test-Path -LiteralPath $marker))" }
  }
  'Webhook fallback tests passed (4 cases).'
} finally {
  Remove-Variable ajopWebhookTestFailure,ajopWebhookTestTime -Scope Global -ErrorAction SilentlyContinue
  if ([IO.Directory]::Exists($dir)) { [IO.Directory]::Delete($dir, $true) }
}
