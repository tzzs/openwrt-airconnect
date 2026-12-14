# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
#
# Start the UPnP engine from an unpacked package, prove it stays alive for a
# few seconds, then stop it. This is the only check that the Windows binaries
# actually load and run on the runner; unit tests cannot prove that.
#
#   pwsh tests/windows/smoke.ps1 -PackageDir dist/windows

[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$PackageDir,
    [int]$Seconds = 8
)

$ErrorActionPreference = 'Stop'
$PackageDir = (Resolve-Path -LiteralPath $PackageDir).Path
Import-Module (Join-Path $PackageDir 'AirBridge.Core.psm1') -Force
$paths = Get-AirBridgePaths -Root $PackageDir

$started = Start-AirBridgeEngine -Paths $paths -Engine upnp
try {
    Start-Sleep -Seconds $Seconds
    $process = Get-Process -Id $started.Pid -ErrorAction SilentlyContinue
    if ($null -eq $process) {
        $tail = ''
        if (Test-Path -LiteralPath $started.Log) {
            $tail = (Get-Content -LiteralPath $started.Log -Tail 20) -join "`n"
        }
        throw "airupnp exited within ${Seconds}s. Log tail:`n$tail"
    }
    if (-not (Test-Path -LiteralPath $started.Log)) {
        throw "airupnp is running but wrote no log at $($started.Log)"
    }
    Write-Host "airupnp is running (pid $($started.Pid)), log: $($started.Log)"
}
finally {
    $null = Stop-AirBridgeEngine -Paths $paths -Engine upnp
}
