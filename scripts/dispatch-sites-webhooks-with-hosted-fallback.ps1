#requires -Version 7.2
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$CredentialFile,
  [Parameter(Mandatory)][string]$LogFile,
  [Parameter(Mandatory)][string]$DispatchScript
)
$ErrorActionPreference = 'Stop'
# A manual run does not prove that the hosted schedule is working.
# On API failure, use the local dispatcher. Server-side leases protect claims.
$hostedFresh = $false
try {
  $uri = 'https://api.github.com/repos/Rocket-Harbor-420/Ajolopeso/actions/workflows/merchant-webhook-dispatch.yml/runs?event=schedule&status=success&per_page=1'
  $response = Invoke-RestMethod -Uri $uri -Headers @{ Accept='application/vnd.github+json'; 'User-Agent'='Ajolopeso-webhook-fallback' } -TimeoutSec 8 -MaximumRedirection 0
  $run = @($response.workflow_runs)[0]
  if ($run -and $run.event -eq 'schedule' -and $run.conclusion -eq 'success') {
    $age = [DateTimeOffset]::UtcNow - [DateTimeOffset]::Parse($run.updated_at)
    $hostedFresh = $age.TotalSeconds -ge 0 -and $age.TotalMinutes -le 12
  }
} catch { $hostedFresh = $false }
if ($hostedFresh) { exit 0 }
& $DispatchScript -CredentialFile $CredentialFile -LogFile $LogFile
exit $LASTEXITCODE
