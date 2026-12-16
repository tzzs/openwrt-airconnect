# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
[CmdletBinding()]
param(
	[Parameter(Position=0)]
	[ValidateSet('start','stop','status','install','uninstall','test')]
	[string]$Command='start',
	[ValidateSet('upnp','cast')][string]$Engine='upnp',
	[string]$NameSuffix='',
	[switch]$Firewall
)
$ErrorActionPreference = 'Stop'
try {
	Import-Module (Join-Path $PSScriptRoot 'AirBridge.Core.psm1') -Force
	$paths = Get-AirBridgePaths -Root $PSScriptRoot
	switch ($Command) {
		'start' { Start-AirBridgeEngine $paths $Engine $NameSuffix | Format-List }
		'stop' { Stop-AirBridgeEngine $paths $Engine | Format-List }
		'status' { Get-AirBridgeStatus $paths | Format-Table -AutoSize }
		'install' {
			$name = Install-AirBridgeTask -Paths $paths -Engine $Engine -NameSuffix $NameSuffix -Firewall:$Firewall
			Write-Host "Installed $name at logon. To start now: .\AirBridge.cmd start -Engine $Engine"
		}
		'uninstall' {
			$engines = if ($PSBoundParameters.ContainsKey('Engine')) { @($Engine) } else { @('upnp','cast') }
			foreach ($id in $engines) {
				Uninstall-AirBridgeTask $paths $id
				Write-Host "Removed the $id task and private firewall rule for this installation."
			}
		}
		'test' {
			$result = Test-AirBridgePackage $paths
			if (!$result.Ok) { throw "Package check failed: $(($result.Missing + $result.Invalid) -join ', ')" }
			Write-Host 'Package OK.'
		}
	}
} catch {
	[Console]::Error.WriteLine($_.Exception.Message)
	exit 1
}
exit 0
