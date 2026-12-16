# SPDX-License-Identifier: MIT
# Exercise the same cmd -> Windows PowerShell 5.1 path users launch.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$PackageDir,[int]$Seconds=8)
$ErrorActionPreference = 'Stop'
$entry = Join-Path $PackageDir 'AirBridge.cmd'
function Invoke-Launcher {
	param([string[]]$Arguments=@())
	& $entry @Arguments
	if ($LASTEXITCODE -ne 0) { throw "Launcher failed ($LASTEXITCODE): $Arguments" }
}
Invoke-Launcher -Arguments @('test')
Invoke-Launcher -Arguments @('status')
foreach ($engine in @('upnp','cast')) {
	$record = Join-Path $PackageDir "run\$engine.pid"
	if (Test-Path $record) { throw "Smoke test requires a fresh package: $record" }
	try {
		if ($engine -eq 'upnp') { Invoke-Launcher }
		else { Invoke-Launcher -Arguments @('start','-Engine','cast','-NameSuffix','Smoke Test') }
		$processId = (Get-Content -LiteralPath $record -Raw | ConvertFrom-Json).id
		Start-Sleep -Seconds $Seconds
		$null = Get-Process -Id $processId -ErrorAction Stop
		$log = Get-ChildItem -LiteralPath (Join-Path $PackageDir logs) -Filter "$engine-*.log"
		if (!$log) { throw "$engine did not create a log" }
		Invoke-Launcher -Arguments @('status')
	} finally {
		Invoke-Launcher -Arguments @('stop','-Engine',$engine)
	}
	if ((Test-Path $record) -or (Get-Process -Id $processId -ErrorAction SilentlyContinue)) {
		throw "$engine did not stop"
	}
}
