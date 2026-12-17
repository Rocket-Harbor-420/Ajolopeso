[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$CredentialFile,
  [Parameter(Mandatory)][string]$LogFile
)
$ErrorActionPreference = 'Stop'
$endpoint = 'https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/v1/automation/webhooks/dispatch'
$log = [IO.Path]::GetFullPath($LogFile)
if (-not [IO.Directory]::Exists([IO.Path]::GetDirectoryName($log))) { throw 'Log directory must exist.' }
$secure=$null;$token=$null;$headers=$null
$record=[ordered]@{timestamp=[DateTimeOffset]::UtcNow.ToString('o');ok=$false;claimed=0;delivered=0;failed=0}
try {
  $secure=ConvertTo-SecureString (Get-Content -LiteralPath $CredentialFile -Raw)
  $token=[Net.NetworkCredential]::new('', $secure).Password
  $headers=@{Authorization='Bearer '+$token}
  $result=Invoke-RestMethod -Uri $endpoint -Method Post -Headers $headers -TimeoutSec 180 -MaximumRedirection 0
  $record.claimed=[int]$result.claimed;$record.delivered=[int]$result.delivered;$record.failed=[int]$result.failed
  $record.ok=($record.failed -eq 0)
} catch {
  # Do not record URLs, bearer values, or response bodies.
} finally {
  $token=$null;$headers=$null
  if ($secure) { $secure.Dispose() }
}
if ([IO.File]::Exists($log) -and ([IO.FileInfo]::new($log)).Length -ge 1048576) {
  $old=$log+'.previous'
  if ([IO.File]::Exists($old)) { [IO.File]::Delete($old) }
  [IO.File]::Move($log,$old)
}
[IO.File]::AppendAllText($log,(($record|ConvertTo-Json -Compress)+[Environment]::NewLine),[Text.UTF8Encoding]::new($false))
if (-not $record.ok) { exit 1 }
exit 0
