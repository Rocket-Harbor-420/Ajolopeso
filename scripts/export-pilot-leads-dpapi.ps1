<#
.SYNOPSIS
Exports Ajolopeso pilot leads to a new Windows DPAPI file for the current user.
.DESCRIPTION
Reads the existing admin credential from a binary DPAPI file. Never prints
contact details or the credential. Store the output outside the repository.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string] $CredentialPath,
  [Parameter(Mandatory)][string] $OutputPath
)

$ErrorActionPreference = 'Stop'
if (-not $IsWindows -and $PSVersionTable.PSEdition -eq 'Core') {
  throw 'This export requires Windows DPAPI.'
}
if (-not [IO.Path]::IsPathFullyQualified($OutputPath) -or
    [IO.Path]::GetExtension($OutputPath) -ne '.dpapi') {
  throw 'OutputPath must be an absolute .dpapi path outside the repository.'
}
$output = [IO.Path]::GetFullPath($OutputPath)
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\', '/')
if ($output.Equals($repo, [StringComparison]::OrdinalIgnoreCase) -or
    $output.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'OutputPath must be outside the repository.'
}
if (-not [IO.Directory]::Exists([IO.Path]::GetDirectoryName($output)) -or [IO.File]::Exists($output)) {
  throw 'The output directory must exist and the output file must be new.'
}

$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$credentialBytes = $null
$payloadBytes = $null
$token = $null
try {
  $credentialBytes = [Security.Cryptography.ProtectedData]::Unprotect(
    [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $CredentialPath).Path), $null, $scope)
  $token = [Text.Encoding]::UTF8.GetString($credentialBytes).Trim([char]0).Trim()
  if ($token.Length -lt 32 -or $token -match '[\r\n]') { throw 'Invalid credential format.' }

  $endpoint = 'https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/api/v1/operations/pilot-leads'
  $uri = $endpoint
  $leads = [Collections.Generic.List[object]]::new()
  $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  $pages = 0
  do {
    if (++$pages -gt 1000) { throw 'Pagination limit exceeded.' }
    $result = Invoke-RestMethod -Uri $uri -Headers @{ Authorization = "Bearer $token" } `
      -MaximumRedirection 0 -TimeoutSec 30
    if ($null -eq $result.leads) { throw 'Invalid response.' }
    foreach ($lead in $result.leads) {
      if ($lead.id -notmatch '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' -or
          -not $seen.Add([string]$lead.id)) { throw 'Invalid or duplicate lead identifier.' }
      $leads.Add($lead)
    }
    $uri = $null
    if ($result.next) {
      if ($result.next.before -notmatch '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$' -or
          $result.next.beforeId -notmatch '^[0-9a-f-]{36}$') { throw 'Invalid pagination cursor.' }
      $uri = $endpoint + '?before=' + [Uri]::EscapeDataString($result.next.before) +
        '&beforeId=' + [Uri]::EscapeDataString($result.next.beforeId)
    }
  } while ($uri)

  $document = @{ schema = 1; observedAt = [DateTime]::UtcNow.ToString('o'); source = $endpoint; leads = $leads.ToArray() }
  $payloadBytes = [Text.Encoding]::UTF8.GetBytes(($document | ConvertTo-Json -Depth 8 -Compress))
  $encrypted = [Security.Cryptography.ProtectedData]::Protect($payloadBytes, $null, $scope)
  $stream = [IO.File]::Open($output, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  try { $stream.Write($encrypted, 0, $encrypted.Length) } finally { $stream.Dispose() }
  [pscustomobject]@{ count = $leads.Count; pages = $pages; encryptedFile = $output; observedAt = $document.observedAt }
} finally {
  if ($credentialBytes) { [Array]::Clear($credentialBytes, 0, $credentialBytes.Length) }
  if ($payloadBytes) { [Array]::Clear($payloadBytes, 0, $payloadBytes.Length) }
  $token = $null
}
