# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
#
# AirBridge.ps1 - the command line the package's AirBridge.cmd exposes.
#
#   AirBridge.cmd start  [-Engine upnp|cast] [-NameSuffix " (PC)"]
#   AirBridge.cmd stop   [-Engine upnp|cast]
#   AirBridge.cmd status
#   AirBridge.cmd install [-Engine upnp|cast] [-NameSuffix ...] [-Firewall]
#   AirBridge.cmd uninstall
#   AirBridge.cmd test
#
# The logic lives in AirBridge.Core.psm1; this file only parses arguments,
# prints results and maps failures to an exit code. Keep it that way.

[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('start', 'stop', 'status', 'install', 'uninstall', 'test')]
    [string]$Command = 'status',

    [ValidateSet('upnp', 'cast')]
    [string]$Engine = 'upnp',

    [string]$NameSuffix = '',

    [switch]$Firewall
)

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'AirBridge.Core.psm1') -Force
$paths = Get-AirBridgePaths -Root $PSScriptRoot

try {
    switch ($Command) {
        'start' {
            Start-AirBridgeEngine -Paths $paths -Engine $Engine -NameSuffix $NameSuffix | Format-List
        }
        'stop' {
            Stop-AirBridgeEngine -Paths $paths -Engine $Engine | Format-List
        }
        'status' {
            Get-AirBridgeStatus -Paths $paths | Format-Table -AutoSize
        }
        'install' {
            Install-AirBridgeTask -Paths $paths -Engine $Engine -NameSuffix $NameSuffix -Firewall:$Firewall
            Write-Host 'Installed the AirBridge task (runs at logon).'
            Write-Host 'Start it now with:  Start-ScheduledTask -TaskName AirBridge'
            Write-Host 'Remove it with:     .\AirBridge.cmd uninstall'
        }
        'uninstall' {
            Uninstall-AirBridgeTask
            foreach ($name in @('upnp', 'cast')) {
                $null = Stop-AirBridgeEngine -Paths $paths -Engine $name
            }
            Write-Host 'Removed the AirBridge task and stopped the engines.'
        }
        'test' {
            $result = Test-AirBridgePackage -Paths $paths
            if (-not $result.Ok) {
                throw "the package is incomplete; missing: $($result.Missing -join ', ')"
            }
            Write-Host 'Package OK.'
        }
    }
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}
exit 0
