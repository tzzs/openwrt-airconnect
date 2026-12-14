# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
#
# AirBridge.Core.psm1 - everything the AirBridge launcher does, as functions.
#
# AirBridge.ps1 is a thin CLI over this module. Keeping the logic here is what
# lets tests/windows/AirBridge.Core.Tests.ps1 exercise it without a real
# AirPlay session: the pure functions (paths, engine metadata, argument
# quoting, layout validation) run anywhere PowerShell runs, and only the
# process and scheduled-task wrappers need Windows.
#
# Written for Windows PowerShell 5.1, which ships with Windows 10/11. Do not
# use PS7-only syntax (ternary, ??, -Parallel): the package must run on a stock
# machine with no extra install.

Set-StrictMode -Version Latest

function Get-AirBridgePaths {
    <#
    .SYNOPSIS
    The directory layout of an unpacked AirBridge package.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Root
    )
    $resolved = (Resolve-Path -LiteralPath $Root).Path
    [pscustomobject]@{
        Root   = $resolved
        Bin    = Join-Path $resolved 'bin'
        Config = Join-Path $resolved 'config'
        Logs   = Join-Path $resolved 'logs'
        Run    = Join-Path $resolved 'run'
    }
}

function Get-AirBridgeEngineInfo {
    <#
    .SYNOPSIS
    Static metadata for one upstream engine.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][ValidateSet('upnp', 'cast')][string]$Engine
    )
    if ($Engine -eq 'upnp') {
        return [pscustomobject]@{
            Engine     = 'upnp'
            Executable = 'airupnp-static.exe'
            Config     = 'airupnp.xml'
            Label      = 'UPnP/DLNA'
        }
    }
    return [pscustomobject]@{
        Engine     = 'cast'
        Executable = 'aircast-static.exe'
        Config     = 'aircast.xml'
        Label      = 'Chromecast'
    }
}

function ConvertTo-ArgumentString {
    <#
    .SYNOPSIS
    Quote an argument array for a Windows command line.

    .DESCRIPTION
    Windows joins arguments with spaces, so any value containing whitespace or
    a quote must be wrapped and its quotes escaped. Paths under
    "C:\Program Files" are the normal case, not an edge case.
    #>
    [CmdletBinding()]
    param(
        [AllowEmptyCollection()][string[]]$Arguments = @()
    )
    $quoted = foreach ($argument in $Arguments) {
        if ($argument -match '[\s"]') {
            '"' + ($argument -replace '"', '\"') + '"'
        }
        else {
            $argument
        }
    }
    return ($quoted -join ' ')
}

function New-AirBridgeEngineArguments {
    <#
    .SYNOPSIS
    The command line for one engine.

    .DESCRIPTION
    -Z keeps the engine non-interactive without daemonizing (Windows has no
    -z). -x selects the XML config, -f the log file and -N the AirPlay name
    format, where %s is the player's own name.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$ConfigPath,
        [string]$LogPath,
        [string]$NameSuffix
    )
    $arguments = @('-Z', '-x', $ConfigPath)
    if ($LogPath) {
        $arguments += @('-f', $LogPath)
    }
    if ($NameSuffix) {
        $suffix = $NameSuffix.Trim()
        if ($suffix) {
            $arguments += @('-N', "%s $suffix")
        }
    }
    return ConvertTo-ArgumentString -Arguments $arguments
}

function Get-AirBridgePid {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths,
        [Parameter(Mandatory)][string]$Engine
    )
    $file = Join-Path $Paths.Run "$Engine.pid"
    if (-not (Test-Path -LiteralPath $file)) {
        return $null
    }
    $text = Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue
    if ($null -eq $text -or $text.Trim() -notmatch '^\d+$') {
        return $null
    }
    return [int]$text.Trim()
}

function Get-AirBridgeProcess {
    <#
    .SYNOPSIS
    The running engine process, or $null.

    .DESCRIPTION
    A PID file outlives its process and Windows reuses PIDs, so the stored id
    is only trusted when the process name still matches the engine. This is
    what keeps "stop" from killing an unrelated process.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths,
        [Parameter(Mandatory)][string]$Engine
    )
    $processId = Get-AirBridgePid -Paths $Paths -Engine $Engine
    if (-not $processId) {
        return $null
    }
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if ($null -eq $process) {
        return $null
    }
    $info = Get-AirBridgeEngineInfo -Engine $Engine
    $expected = [System.IO.Path]::GetFileNameWithoutExtension($info.Executable)
    if ($process.ProcessName -ne $expected) {
        return $null
    }
    return $process
}

function Start-AirBridgeEngine {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths,
        [ValidateSet('upnp', 'cast')][string]$Engine = 'upnp',
        [string]$NameSuffix
    )
    $info = Get-AirBridgeEngineInfo -Engine $Engine
    $executable = Join-Path $Paths.Bin $info.Executable
    if (-not (Test-Path -LiteralPath $executable)) {
        throw "missing engine: $executable (is this an unpacked AirBridge package?)"
    }
    $running = Get-AirBridgeProcess -Paths $Paths -Engine $Engine
    if ($null -ne $running) {
        throw "$Engine is already running (pid $($running.Id))"
    }
    $config = Join-Path $Paths.Config $info.Config
    if (-not (Test-Path -LiteralPath $config)) {
        throw "missing config: $config"
    }
    New-Item -ItemType Directory -Force -Path $Paths.Logs, $Paths.Run | Out-Null
    $log = Join-Path $Paths.Logs ('{0}-{1}.log' -f $Engine, (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $arguments = New-AirBridgeEngineArguments -ConfigPath $config -LogPath $log -NameSuffix $NameSuffix
    $process = Start-Process -FilePath $executable -ArgumentList $arguments `
        -WorkingDirectory $Paths.Bin -WindowStyle Hidden -PassThru
    Set-Content -LiteralPath (Join-Path $Paths.Run "$Engine.pid") -Value $process.Id
    return [pscustomobject]@{
        Engine = $Engine
        Pid    = $process.Id
        Config = $config
        Log    = $log
    }
}

function Stop-AirBridgeEngine {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths,
        [ValidateSet('upnp', 'cast')][string]$Engine = 'upnp'
    )
    $process = Get-AirBridgeProcess -Paths $Paths -Engine $Engine
    if ($null -ne $process) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        $null = $process.WaitForExit(5000)
    }
    Remove-Item -LiteralPath (Join-Path $Paths.Run "$Engine.pid") -ErrorAction SilentlyContinue
    return [pscustomobject]@{
        Engine  = $Engine
        Stopped = ($null -ne $process)
    }
}

function Get-AirBridgeStatus {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths
    )
    foreach ($engine in @('upnp', 'cast')) {
        $info = Get-AirBridgeEngineInfo -Engine $engine
        $process = Get-AirBridgeProcess -Paths $Paths -Engine $engine
        $processId = $null
        if ($null -ne $process) {
            $processId = $process.Id
        }
        [pscustomobject]@{
            Engine  = $engine
            Label   = $info.Label
            Running = ($null -ne $process)
            Pid     = $processId
        }
    }
}

function New-AirBridgeTaskArguments {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Root,
        [ValidateSet('upnp', 'cast')][string]$Engine = 'upnp',
        [string]$NameSuffix
    )
    # Built as a string, not with Join-Path: this function is exercised on
    # non-Windows hosts too, where "C:" is not a drive and Join-Path throws.
    $script = $Root.TrimEnd('\', '/') + '\AirBridge.ps1'
    $arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" start -Engine $Engine"
    if ($NameSuffix) {
        $arguments += " -NameSuffix `"$NameSuffix`""
    }
    return $arguments
}

function Install-AirBridgeTask {
    <#
    .SYNOPSIS
    Register a per-user scheduled task that starts the bridge at logon.

    .DESCRIPTION
    A scheduled task instead of a Windows service on purpose: it needs no
    administrator rights and no service wrapper, which is the right trade for
    a test package. Firewall rules do need elevation and are opt-in.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths,
        [ValidateSet('upnp', 'cast')][string]$Engine = 'upnp',
        [string]$NameSuffix,
        [switch]$Firewall
    )
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument (New-AirBridgeTaskArguments -Root $Paths.Root -Engine $Engine -NameSuffix $NameSuffix) `
        -WorkingDirectory $Paths.Root
    $trigger = New-ScheduledTaskTrigger -AtLogOn
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
    $null = Register-ScheduledTask -TaskName 'AirBridge' -Action $action -Trigger $trigger `
        -Settings $settings -Description 'AirBridge AirPlay bridge' -Force
    if ($Firewall) {
        Add-AirBridgeFirewallRule -Paths $Paths
    }
}

function Uninstall-AirBridgeTask {
    [CmdletBinding()]
    param()
    Unregister-ScheduledTask -TaskName 'AirBridge' -Confirm:$false -ErrorAction SilentlyContinue
}

function Add-AirBridgeFirewallRule {
    <#
    .SYNOPSIS
    Allow the engines through the Windows firewall on private networks.

    .DESCRIPTION
    Program-scoped rules cover every port the engines open (RTSP, RTP, HTTP,
    SSDP, mDNS) without enumerating them. Requires an elevated shell.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths
    )
    foreach ($name in @('airupnp-static.exe', 'aircast-static.exe')) {
        $program = Join-Path $Paths.Bin $name
        if (-not (Test-Path -LiteralPath $program)) {
            continue
        }
        $display = "AirBridge ($name)"
        if ($null -eq (Get-NetFirewallRule -DisplayName $display -ErrorAction SilentlyContinue)) {
            New-NetFirewallRule -DisplayName $display -Direction Inbound -Program $program `
                -Action Allow -Profile Private | Out-Null
        }
    }
}

function Test-AirBridgePackage {
    <#
    .SYNOPSIS
    Check that an unpacked package has the files the launcher needs.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]$Paths
    )
    $required = @(
        'AirBridge.ps1'
        'AirBridge.Core.psm1'
        'bin/airupnp-static.exe'
        'bin/aircast-static.exe'
        'config/airupnp.xml'
        'config/aircast.xml'
    )
    $missing = @()
    foreach ($relative in $required) {
        if (-not (Test-Path -LiteralPath (Join-Path $Paths.Root $relative))) {
            $missing += $relative
        }
    }
    return [pscustomobject]@{
        Ok      = ($missing.Count -eq 0)
        Missing = $missing
    }
}

Export-ModuleMember -Function Get-AirBridgePaths, Get-AirBridgeEngineInfo, ConvertTo-ArgumentString, `
    New-AirBridgeEngineArguments, Get-AirBridgePid, Get-AirBridgeProcess, Start-AirBridgeEngine, `
    Stop-AirBridgeEngine, Get-AirBridgeStatus, New-AirBridgeTaskArguments, Install-AirBridgeTask, `
    Uninstall-AirBridgeTask, Add-AirBridgeFirewallRule, Test-AirBridgePackage
