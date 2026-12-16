# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
# Keep this module compatible with Windows PowerShell 5.1.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:layout = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'layout.json') -Raw | ConvertFrom-Json
$script:runtimeMessage = 'Install Microsoft Visual C++ v14 Redistributable (x86), then retry: https://aka.ms/vs/17/release/vc_redist.x86.exe'

function Get-AirBridgePaths {
	param([Parameter(Mandatory)][string]$Root)
	$resolved = (Resolve-Path -LiteralPath $Root -ErrorAction Stop).ProviderPath
	[pscustomobject]@{
		Root = $resolved
		Bin = Join-Path $resolved 'bin'
		Config = Join-Path $resolved 'config'
		Logs = Join-Path $resolved 'logs'
		Run = Join-Path $resolved 'run'
	}
}

function Get-AirBridgeEngineInfo {
	param([Parameter(Mandatory)][ValidateSet('upnp','cast')][string]$Engine)
	$info = $script:layout.engines.$Engine
	[pscustomobject]@{
		Engine = $Engine
		Executable = $info.root + '-static.exe'
		Config = $info.root + '.xml'
		Label = $info.label
	}
}

function ConvertTo-ArgumentString {
	param([AllowEmptyCollection()][string[]]$Arguments = @())
	# Windows argv parsing doubles backslashes before a quote (including
	# the closing quote). Use the same rules for scheduled and direct runs.
	$quoted = foreach ($arg in $Arguments) {
		if ($arg -eq '' -or $arg -match '[\s"]') {
			$escaped = $arg -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1'
			'"' + $escaped + '"'
		} else { $arg }
	}
	return ($quoted -join ' ')
}

function Assert-AirBridgeSuffix {
	param([string]$Suffix)
	if ($Suffix -match '[%\x00-\x1f]') { throw 'NameSuffix cannot contain percent or control characters.' }
}

function New-AirBridgeEngineArguments {
	param([Parameter(Mandatory)][string]$ConfigPath, [string]$LogPath, [string]$NameSuffix)
	Assert-AirBridgeSuffix $NameSuffix
	$arguments = @('-Z','-x',$ConfigPath)
	if ($LogPath) { $arguments += @('-f',$LogPath) }
	if ($NameSuffix.Trim()) { $arguments += @('-N',('%s ' + $NameSuffix.Trim())) }
	ConvertTo-ArgumentString -Arguments $arguments
}

function Test-AirBridgeRuntime {
	# The engines are PE32 even on 64-bit Windows. A 32-bit shell sees
	# SysWOW64 through file system redirection as well.
	if ($env:OS -ne 'Windows_NT') { return $true }
	$system = if ([Environment]::Is64BitOperatingSystem) { 'SysWOW64' } else { 'System32' }
	return Test-Path -LiteralPath (Join-Path $env:SystemRoot "$system\VCRUNTIME140.dll") -PathType Leaf
}

function Test-AirBridgePackage {
	param([Parameter(Mandatory)]$Paths)
	$required = @($script:layout.launcher) + @($script:layout.documents) + @('AIRBRIDGE.SHA256')
	foreach ($engine in $script:layout.engines.PSObject.Properties.Name) {
		$info = Get-AirBridgeEngineInfo $engine
		$required += @("bin/$($info.Executable)","config/$($info.Config)")
	}
	$missing = @()
	$invalid = @()
	foreach ($relative in $required) {
		$file = Join-Path $Paths.Root $relative
		if (!(Test-Path -LiteralPath $file -PathType Leaf) -or !(Get-Item -LiteralPath $file).Length) {
			$missing += $relative
		} elseif ($relative -like 'config/*') {
			try {
				$xml = [xml](Get-Content -LiteralPath $file -Raw -Encoding UTF8)
				if ($xml.DocumentElement.Name -cne [IO.Path]::GetFileNameWithoutExtension($file)) { $invalid += $relative }
			} catch { $invalid += $relative }
		}
	}
	# XML is intentionally editable. Verify the digest of every immutable file.
	if ('AIRBRIDGE.SHA256' -notin $missing) {
		$hashes = @(Get-Content -LiteralPath (Join-Path $Paths.Root 'AIRBRIDGE.SHA256'))
		foreach ($rel in $required) {
			if ($rel -eq 'AIRBRIDGE.SHA256' -or $rel -like 'config/*' -or $rel -in $missing) { continue }
			$hash = (Get-FileHash -LiteralPath (Join-Path $Paths.Root $rel) -Algorithm SHA256).Hash
			if ("$hash  $rel" -notin $hashes) { $invalid += $rel }
		}
	}
	if (!(Test-AirBridgeRuntime)) { $invalid += $script:runtimeMessage }
	[pscustomobject]@{ Ok = ($missing.Count + $invalid.Count -eq 0); Missing = $missing; Invalid = $invalid }
}

function Get-AirBridgeProcess {
	param([Parameter(Mandatory)]$Paths,[Parameter(Mandatory)][ValidateSet('upnp','cast')]$Engine)
	$file = Join-Path $Paths.Run "$Engine.pid"
	if (!(Test-Path -LiteralPath $file)) { return $null }
	$identity = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
	if ($identity -isnot [pscustomobject]) { throw "Legacy PID file $file. Check the old engine before removing it." }
	$process = Get-Process -Id ([int]$identity.id) -ErrorAction SilentlyContinue
	if (!$process) { return $null }
	$expected = Join-Path $Paths.Bin (Get-AirBridgeEngineInfo $Engine).Executable
	if (!$process.Path) { throw "Cannot verify process path for $Engine" }
	if ($process.Path -ne $expected -or $process.StartTime.ToUniversalTime().Ticks -ne [long]$identity.started) {
		return $null
	}
	return $process
}

function Get-AirBridgePid {
	param([Parameter(Mandatory)]$Paths,[Parameter(Mandatory)]$Engine)
	$process = Get-AirBridgeProcess $Paths $Engine
	if ($process) { return $process.Id }
}

function Enter-AirBridgeLock {
	param($Paths,$Engine)
	$null = [IO.Directory]::CreateDirectory($Paths.Run)
	# An exclusive handle covers the entire transaction across shells and
	# logon sessions. Windows releases the lock if this shell exits.
	[IO.File]::Open((Join-Path $Paths.Run "$Engine.lock"),'OpenOrCreate','ReadWrite','None')
}

function Stop-AirBridgeProcess {
	param($Process)
	if (!$Process.HasExited) { $Process.Kill() }
	if (!$Process.WaitForExit(5000)) { throw "Engine $($Process.Id) did not stop. Keeping the PID record." }
}

function Start-AirBridgeEngine {
	param([Parameter(Mandatory)]$Paths,[ValidateSet('upnp','cast')][string]$Engine = 'upnp',[string]$NameSuffix)
	$lock = Enter-AirBridgeLock $Paths $Engine
	try {
		if (Get-AirBridgeProcess $Paths $Engine) { throw "$Engine is already running" }
		$check = Test-AirBridgePackage $Paths
		if (!$check.Ok) { throw "Package check failed: $(($check.Missing + $check.Invalid) -join ', ')" }
		$info = Get-AirBridgeEngineInfo $Engine
		$exe = Join-Path $Paths.Bin $info.Executable
		$config = Join-Path $Paths.Config $info.Config
		$null = [IO.Directory]::CreateDirectory($Paths.Logs)
		$log = Join-Path $Paths.Logs ('{0}-{1}.log' -f $Engine,(Get-Date -Format 'yyyyMMdd-HHmmssfff'))
		$arguments = New-AirBridgeEngineArguments -ConfigPath $config -LogPath $log -NameSuffix $NameSuffix
		$file = Join-Path $Paths.Run "$Engine.pid"
		$process = Start-Process -FilePath $exe -ArgumentList $arguments -WorkingDirectory $Paths.Bin -WindowStyle Hidden -PassThru -ErrorAction Stop
		try {
			if ($process.WaitForExit(1200)) { throw "$Engine exited during startup ($($process.ExitCode)). Check $log" }
			$identity = @{id=$process.Id; started=$process.StartTime.ToUniversalTime().Ticks.ToString()}
			$identity | ConvertTo-Json -Compress | Set-Content -LiteralPath "$file.tmp" -Encoding ASCII -ErrorAction Stop
			Move-Item -LiteralPath "$file.tmp" -Destination $file -Force -ErrorAction Stop
		} catch {
			Stop-AirBridgeProcess $process
			throw
		}
		[pscustomobject]@{ Engine=$Engine; Pid=$process.Id; Config=$config; Log=$log }
	} finally { $lock.Dispose() }
}

function Stop-AirBridgeEngine {
	param([Parameter(Mandatory)]$Paths,[ValidateSet('upnp','cast')][string]$Engine = 'upnp')
	$lock = Enter-AirBridgeLock $Paths $Engine
	try {
		$process = Get-AirBridgeProcess $Paths $Engine
		if ($process) { Stop-AirBridgeProcess $process }
		$file = Join-Path $Paths.Run "$Engine.pid"
		if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -ErrorAction Stop }
		[pscustomobject]@{ Engine=$Engine; Stopped=($null -ne $process) }
	} finally { $lock.Dispose() }
}

function Get-AirBridgeStatus {
	param([Parameter(Mandatory)]$Paths)
	foreach ($engine in $script:layout.engines.PSObject.Properties.Name) {
		$processId = Get-AirBridgePid $Paths $engine
		[pscustomobject]@{
			Engine = $engine
			Label = (Get-AirBridgeEngineInfo $engine).Label
			Running = ($null -ne $processId)
			Pid = $processId
		}
	}
}

function New-AirBridgeTaskArguments {
	param([Parameter(Mandatory)][string]$Root, [ValidateSet('upnp','cast')][string]$Engine = 'upnp',[string]$NameSuffix)
	Assert-AirBridgeSuffix $NameSuffix
	$scriptPath = $Root.TrimEnd('\','/') + '\AirBridge.ps1'
	$arguments = @('-NoProfile','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',$scriptPath,'start','-Engine',$Engine)
	if ($NameSuffix) { $arguments += @('-NameSuffix',$NameSuffix) }
	ConvertTo-ArgumentString -Arguments $arguments
}

function Get-AirBridgeInstallId {
	param($Paths,$Engine,[string]$UserId = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
	$key = $UserId + '|' + $Paths.Root.TrimEnd('\','/').ToUpperInvariant()
	$sha = [Security.Cryptography.SHA256]::Create()
	try {
		$digest = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($key))).Replace('-','')
		return "AirBridge-$Engine-$($digest.Substring(0,24))"
	} finally { $sha.Dispose() }
}

function Get-AirBridgeOwnedTask {
	param($Paths,$Name)
	$task = Get-ScheduledTask -TaskPath '\' -ErrorAction Stop | Where-Object { $_.TaskName -eq $Name }
	if ($task -and ($task.Description -ne $Name -or $task.Actions.Count -ne 1 -or
		$task.Actions[0].WorkingDirectory -ne $Paths.Root)) {
		throw "Refusing to modify a different task: $Name"
	}
	return $task
}

function Set-AirBridgeRule {
	param($Paths,$Engine,$Name,[switch]$Remove)
	$program = Join-Path $Paths.Bin (Get-AirBridgeEngineInfo $Engine).Executable
	$rule = Get-NetFirewallRule -PolicyStore PersistentStore -ErrorAction Stop | Where-Object { $_.Name -eq $Name }
	if ($rule) {
		$filter = $rule | Get-NetFirewallApplicationFilter -ErrorAction Stop
		if ($rule.Group -ne 'AirBridge' -or $filter.Program -ne $program) {
			throw "Refusing to modify a different firewall rule: $Name"
		}
		if ($Remove) {
			$rule | Remove-NetFirewallRule -ErrorAction Stop
		} else {
			$rule | Set-NetFirewallRule -Enabled True -Direction Inbound -Action Allow -Profile Private -ErrorAction Stop
		}
	} elseif (!$Remove) {
		$null = New-NetFirewallRule -Name $Name -DisplayName $Name -Group 'AirBridge' -Direction Inbound `
			-Program $program -Action Allow -Profile Private -ErrorAction Stop
	}
}

function Install-AirBridgeTask {
	param([Parameter(Mandatory)]$Paths,[ValidateSet('upnp','cast')][string]$Engine = 'upnp',[string]$NameSuffix,[switch]$Firewall)
	$check = Test-AirBridgePackage $Paths
	if (!$check.Ok) { throw "Package check failed: $(($check.Missing + $check.Invalid) -join ', ')" }
	$name = Get-AirBridgeInstallId $Paths $Engine
	$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
	$existing = Get-AirBridgeOwnedTask $Paths $name
	$arguments = New-AirBridgeTaskArguments -Root $Paths.Root -Engine $Engine -NameSuffix $NameSuffix
	$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $Paths.Root
	$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
	$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
	$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
	$null = Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Principal $principal `
		-Settings $settings -Description $name -Force:($null -ne $existing) -ErrorAction Stop
	if ($Firewall) {
		try { Set-AirBridgeRule $Paths $Engine $name }
		catch {
			if (!$existing) { Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false -ErrorAction Stop }
			throw
		}
	}
	return $name
}

function Uninstall-AirBridgeTask {
	param([Parameter(Mandatory)]$Paths,[ValidateSet('upnp','cast')][string]$Engine = 'upnp')
	$name = Get-AirBridgeInstallId $Paths $Engine
	if (Get-AirBridgeOwnedTask $Paths $name) {
		Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false -ErrorAction Stop
	}
	$null = Stop-AirBridgeEngine -Paths $Paths -Engine $Engine
	Set-AirBridgeRule $Paths $Engine $name -Remove
}

Export-ModuleMember -Function Get-AirBridgePaths, Get-AirBridgeEngineInfo, ConvertTo-ArgumentString, `
	New-AirBridgeEngineArguments, Get-AirBridgePid, Get-AirBridgeProcess, Start-AirBridgeEngine, `
	Stop-AirBridgeEngine, Get-AirBridgeStatus, New-AirBridgeTaskArguments, Install-AirBridgeTask, `
	Uninstall-AirBridgeTask, Test-AirBridgePackage
