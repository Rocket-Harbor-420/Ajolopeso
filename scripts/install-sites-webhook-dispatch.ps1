[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$OperationsBundle,
  [Parameter(Mandatory)][string]$CredentialFile,
  [Parameter(Mandatory)][string]$DispatchScript,
  [Parameter(Mandatory)][string]$LogFile,
  [switch]$ConfirmInstall
)
$ErrorActionPreference='Stop'
if (-not $ConfirmInstall) { throw 'Specify -ConfirmInstall to install the local dispatcher.' }
$name='Ajolopeso-Base-Webhook-Dispatch'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { throw 'Task already exists; inspect it before replacing.' }
if (Test-Path -LiteralPath $CredentialFile) { throw 'Credential file already exists; inspect it before replacing.' }
$script=(Resolve-Path -LiteralPath $DispatchScript).Path
$credential=[IO.Path]::GetFullPath($CredentialFile)
$log=[IO.Path]::GetFullPath($LogFile)
if (-not [IO.Directory]::Exists([IO.Path]::GetDirectoryName($credential)) -or
    -not [IO.Directory]::Exists([IO.Path]::GetDirectoryName($log))) { throw 'Output directories must exist.' }
$secure=$null;$derivedSecure=$null;$hmac=$null;$root=$null;$derived=$null
try {
  $bundle=Get-Content -LiteralPath $OperationsBundle -Raw | ConvertFrom-Json
  $secure=ConvertTo-SecureString $bundle.OPERATIONS_BEARER_TOKEN
  $root=[Net.NetworkCredential]::new('', $secure).Password
  if ($root.Length -lt 32) { throw 'Invalid operations credential.' }
  $hmac=[Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($root))
  $bytes=$hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes('ajolopeso-webhook-dispatch-v1'))
  $derived=[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  [Array]::Clear($bytes,0,$bytes.Length)
  $derivedSecure=ConvertTo-SecureString $derived -AsPlainText -Force
  [IO.File]::WriteAllText($credential,(ConvertFrom-SecureString $derivedSecure),[Text.UTF8Encoding]::new($false))
} finally {
  $root=$null;$derived=$null
  if ($hmac) { $hmac.Dispose() }
  if ($secure) { $secure.Dispose() }
  if ($derivedSecure) { $derivedSecure.Dispose() }
}
$exe=(Get-Command pwsh -ErrorAction Stop).Source
$action=New-ScheduledTaskAction -Execute $exe -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -CredentialFile "{1}" -LogFile "{2}"' -f $script,$credential,$log)
$trigger=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Scoped Ajolopeso webhook retries while the operator is signed in.' | Out-Null
[pscustomobject]@{task=$name;credentialStored=$true;intervalMinutes=15;log=$log}
