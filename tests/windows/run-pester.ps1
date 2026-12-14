# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
#
# Run the Windows-side test suite. Used by .github/workflows/windows.yml and
# runnable by hand:
#
#   pwsh tests/windows/run-pester.ps1 -PackageDir dist/windows
#
# -PackageDir enables the integration block that checks an assembled package.

[CmdletBinding()]
param(
    [string]$PackageDir
)

$ErrorActionPreference = 'Stop'

if ($PackageDir) {
    $env:AIRBRIDGE_PACKAGE_DIR = (Resolve-Path -LiteralPath $PackageDir).Path
}
else {
    Remove-Item Env:AIRBRIDGE_PACKAGE_DIR -ErrorAction SilentlyContinue
}

Import-Module Pester -MinimumVersion 5.0

$configuration = New-PesterConfiguration
$configuration.Run.Path = $PSScriptRoot
$configuration.Run.Exit = $true
$configuration.Output.Verbosity = 'Detailed'
Invoke-Pester -Configuration $configuration
