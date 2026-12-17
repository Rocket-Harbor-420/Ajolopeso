[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$MonitorScript,
  [Parameter(Mandatory)][string]$LogFile,
  [switch]$ExpectActive,
  [switch]$ConfirmInstall
)
$ErrorActionPreference = 'Stop'
if (-not $ConfirmInstall) { throw 'Specify -ConfirmInstall to install the local monitor.' }
$name = 'Ajolopeso-Base-Production-Health'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { throw 'Task already exists. Inspect it before replacing.' }
$script = (Resolve-Path -LiteralPath $MonitorScript).Path
$log = [IO.Path]::GetFullPath($LogFile)
if (-not [IO.File]::Exists($script) -or -not [IO.Directory]::Exists([IO.Path]::GetDirectoryName($log))) { throw 'Monitor and log directory must exist.' }
if ($script.Contains('"') -or $log.Contains('"')) { throw 'Paths cannot contain quotes.' }
$exe = (Get-Command pwsh -ErrorAction Stop).Source
& $exe -NoProfile -NonInteractive -File $script -LogFile $log -SelfTest
if ($LASTEXITCODE -ne 0) { throw 'Monitor self-test failed.' }
$arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -LogFile "{1}"' -f $script,$log
if ($ExpectActive) { $arguments += ' -ExpectActive' }
$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 30)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Read-only Ajolopeso Base payment health and local notifications.' | Out-Null
[pscustomobject]@{task=$name; intervalMinutes=30; expected=if ($ExpectActive) {'active'} else {'paused'}; log=$log}
