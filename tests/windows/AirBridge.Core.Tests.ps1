# SPDX-License-Identifier: MIT
# Copyright (c) 2026 tzzs
#
# Pester tests for apps/windows/files/AirBridge.Core.psm1.
#
# Run on Windows CI (tests/windows/run-pester.ps1); the pure functions also run
# on any host with PowerShell 7. The integration block is skipped unless
# AIRBRIDGE_PACKAGE_DIR points at an assembled package.

BeforeAll {
	$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
	Import-Module (Join-Path $repoRoot 'apps/windows/files/AirBridge.Core.psm1') -Force
	$script:repoRoot = $repoRoot
}

Describe 'Get-AirBridgePaths' {
	It 'derives every directory from the root' {
		$paths = Get-AirBridgePaths -Root $script:repoRoot
		$paths.Root | Should -Be $script:repoRoot
		$paths.Bin | Should -Be (Join-Path $script:repoRoot 'bin')
		$paths.Config | Should -Be (Join-Path $script:repoRoot 'config')
		$paths.Logs | Should -Be (Join-Path $script:repoRoot 'logs')
		$paths.Run | Should -Be (Join-Path $script:repoRoot 'run')
	}

	It 'rejects a root that does not exist' {
		{ Get-AirBridgePaths -Root (Join-Path $TestDrive 'missing') } | Should -Throw
	}
}

Describe 'Get-AirBridgeEngineInfo' {
	It 'maps upnp to the UPnP engine' {
		$info = Get-AirBridgeEngineInfo -Engine upnp
		$info.Executable | Should -Be 'airupnp-static.exe'
		$info.Config | Should -Be 'airupnp.xml'
		$info.Label | Should -Be 'UPnP/DLNA'
	}

	It 'maps cast to the Chromecast engine' {
		$info = Get-AirBridgeEngineInfo -Engine cast
		$info.Executable | Should -Be 'aircast-static.exe'
		$info.Config | Should -Be 'aircast.xml'
		$info.Label | Should -Be 'Chromecast'
	}
}

Describe 'ConvertTo-ArgumentString' {
	It 'leaves arguments without spaces alone' {
		ConvertTo-ArgumentString -Arguments @('-Z', '-x', 'C:\AirBridge\airupnp.xml') |
			Should -Be '-Z -x C:\AirBridge\airupnp.xml'
	}

	It 'quotes arguments containing spaces' {
		ConvertTo-ArgumentString -Arguments @('-x', 'C:\Program Files\AirBridge\airupnp.xml') |
			Should -Be '-x "C:\Program Files\AirBridge\airupnp.xml"'
	}

	It 'escapes embedded quotes' {
		ConvertTo-ArgumentString -Arguments @('say "hi"') | Should -Be '"say \"hi\""'
	}
}

Describe 'New-AirBridgeEngineArguments' {
	It 'always runs non-interactive with a config' {
		New-AirBridgeEngineArguments -ConfigPath 'C:\a\airupnp.xml' | Should -Be '-Z -x C:\a\airupnp.xml'
	}

	It 'adds the log file and the AirPlay name suffix' {
		New-AirBridgeEngineArguments -ConfigPath 'C:\a\airupnp.xml' -LogPath 'C:\a\log.txt' `
			-NameSuffix ' (PC)' | Should -Be '-Z -x C:\a\airupnp.xml -f C:\a\log.txt -N "%s (PC)"'
	}
}

Describe 'Test-AirBridgePackage' {
	It 'reports every missing file for an empty package' {
		$root = Join-Path $TestDrive 'empty'
		New-Item -ItemType Directory -Path $root | Out-Null
		$result = Test-AirBridgePackage -Paths (Get-AirBridgePaths -Root $root)
		$result.Ok | Should -BeFalse
		$result.Missing | Should -Contain 'bin/airupnp-static.exe'
		$result.Missing | Should -Contain 'config/airupnp.xml'
	}

	It 'rejects placeholder files, invalid XML and a missing cmd launcher' {
		$root = Join-Path $TestDrive 'complete'
		foreach ($relative in @(
				'bin/airupnp-static.exe', 'bin/aircast-static.exe',
				'config/airupnp.xml', 'config/aircast.xml',
				'AirBridge.ps1', 'AirBridge.Core.psm1')) {
			$path = Join-Path $root $relative
			New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
			Set-Content -LiteralPath $path -Value 'x'
		}
		$result = Test-AirBridgePackage -Paths (Get-AirBridgePaths -Root $root)
		$result.Ok | Should -BeFalse
		$result.Missing | Should -Contain 'AirBridge.cmd'
		$result.Invalid | Should -Contain 'config/airupnp.xml'
	}
}

Describe 'Stop-AirBridgeEngine' {
	It 'is a no-op when nothing is running' {
		$root = Join-Path $TestDrive 'stopped'
		New-Item -ItemType Directory -Force -Path $root | Out-Null
		$paths = Get-AirBridgePaths -Root $root
		$null = New-Item -ItemType Directory -Force -Path $paths.Run
		$result = Stop-AirBridgeEngine -Paths $paths -Engine upnp
		$result.Stopped | Should -BeFalse
	}
}

Describe 'New-AirBridgeTaskArguments' {
	It 'starts the requested engine with the package script' {
		$arguments = New-AirBridgeTaskArguments -Root 'C:\AirBridge' -Engine cast
		$arguments | Should -Be '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\AirBridge\AirBridge.ps1 start -Engine cast'
	}

	It 'keeps a name suffix as one quoted argument' {
		$arguments = New-AirBridgeTaskArguments -Root 'C:\AirBridge' -NameSuffix ' (Study)'
		$arguments | Should -BeLike '*-NameSuffix " (Study)"'
	}
}

Describe 'assembled package' -Skip:([string]::IsNullOrEmpty($env:AIRBRIDGE_PACKAGE_DIR)) {
	BeforeAll {
		$script:package = Get-AirBridgePaths -Root $env:AIRBRIDGE_PACKAGE_DIR
	}

	It 'contains every required file' {
		$result = Test-AirBridgePackage -Paths $script:package
		$result.Missing | Should -BeNullOrEmpty
		$result.Ok | Should -BeTrue
	}

	It 'ships well-formed engine XML' {
		foreach ($name in @('airupnp.xml', 'aircast.xml')) {
			{ [xml](Get-Content -LiteralPath (Join-Path $script:package.Config $name) -Raw) } |
				Should -Not -Throw
		}
	}
}

Describe 'CLI and installation safety' {
	It 'quotes task arguments exactly like direct arguments' {
		$argsLine = New-AirBridgeTaskArguments -Root 'C:\Music Box' -NameSuffix 'say "hi"\'
		$argsLine.Contains('"C:\Music Box\AirBridge.ps1"') | Should -BeTrue
		$argsLine.EndsWith('"say \"hi\"\\"') | Should -BeTrue
		{ New-AirBridgeEngineArguments -ConfigPath 'x' -NameSuffix '%s' } | Should -Throw
		{ New-AirBridgeTaskArguments -Root 'C:\Music' -NameSuffix '%s' } | Should -Throw
	}

	It 'keeps accounts, paths and engine identities independent' {
		InModuleScope AirBridge.Core {
			$a = Get-AirBridgeInstallId @{Root='C:\One'} upnp alice
			$a | Should -Be (Get-AirBridgeInstallId @{Root='c:\one\'} upnp alice)
			$a | Should -Not -Be (Get-AirBridgeInstallId @{Root='C:\One'} cast alice)
			$a | Should -Not -Be (Get-AirBridgeInstallId @{Root='C:\Two'} upnp alice)
			$a | Should -Not -Be (Get-AirBridgeInstallId @{Root='C:\One'} upnp bob)
		}
	}

	It 'explains how to recover when only x64 runtime is present' {
		Mock Test-AirBridgeRuntime -ModuleName AirBridge.Core { $false }
		$check = Test-AirBridgePackage (Get-AirBridgePaths $TestDrive)
		$check.Invalid -join ' ' | Should -Match 'vc_redist.x86.exe'
	}

	It 'does not allow two simultaneous engine transactions' {
		$paths = Get-AirBridgePaths $TestDrive
		$null = [IO.Directory]::CreateDirectory($paths.Run)
		$handle = [IO.File]::Open((Join-Path $paths.Run 'cast.lock'),'OpenOrCreate','ReadWrite','None')
		try { { Stop-AirBridgeEngine $paths cast } | Should -Throw }
		finally { $handle.Dispose() }
		(Stop-AirBridgeEngine $paths cast).Stopped | Should -BeFalse
	}

	It 'does not match a reused PID from another executable' {
		$paths = Get-AirBridgePaths $TestDrive
		$null = [IO.Directory]::CreateDirectory($paths.Run)
		@{id=$PID;started=(Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks.ToString()} |
			ConvertTo-Json | Set-Content (Join-Path $paths.Run 'upnp.pid')
		Get-AirBridgeProcess $paths upnp | Should -BeNullOrEmpty
	}

	It 'preserves process identity if termination fails' {
		$paths = Get-AirBridgePaths $TestDrive
		$null = [IO.Directory]::CreateDirectory($paths.Run)
		$file = Join-Path $paths.Run 'cast.pid'
		Set-Content $file 'retained'
		Mock Get-AirBridgeProcess -ModuleName AirBridge.Core { @{Id=123} }
		Mock Stop-AirBridgeProcess -ModuleName AirBridge.Core { throw 'timed out' }
		{ Stop-AirBridgeEngine $paths cast } | Should -Throw '*timed out*'
		Get-Content $file | Should -Be 'retained'
	}

	It 'reports a timeout even when Kill returned successfully' {
		InModuleScope AirBridge.Core {
			$p = [pscustomobject]@{Id=1;HasExited=$false}
			$p | Add-Member ScriptMethod Kill {}
			$p | Add-Member ScriptMethod WaitForExit { $false }
			{ Stop-AirBridgeProcess $p } | Should -Throw '*did not stop*'
		}
	}
}

Describe 'start recovery' {
	BeforeEach {
		$paths = Get-AirBridgePaths $TestDrive
		Mock Test-AirBridgePackage -ModuleName AirBridge.Core { @{Ok=$true} }
		Mock Stop-AirBridgeProcess -ModuleName AirBridge.Core {}
	}
	It 'rejects a child that exits immediately' {
		Mock Start-Process -ModuleName AirBridge.Core {
			$p = [pscustomobject]@{Id=123;ExitCode=7}
			$p | Add-Member ScriptMethod WaitForExit { $true }
			return $p
		}
		{ Start-AirBridgeEngine $paths upnp } | Should -Throw '*exited during startup*'
		Test-Path (Join-Path $paths.Run 'upnp.pid') | Should -BeFalse
	}
	It 'reaps a child if its PID cannot be saved' {
		Mock Start-Process -ModuleName AirBridge.Core {
			$p = [pscustomobject]@{Id=123;StartTime=(Get-Date)}
			$p | Add-Member ScriptMethod WaitForExit { $false }
			return $p
		}
		Mock Set-Content -ModuleName AirBridge.Core { throw 'write failed' }
		{ Start-AirBridgeEngine $paths upnp } | Should -Throw '*write failed*'
		Should -Invoke Stop-AirBridgeProcess -ModuleName AirBridge.Core -Times 1 -Exactly
	}
}

Describe 'package integrity and installation ownership' {
	It 'launches Windows PowerShell from a PowerShell 7 module environment' -Skip:($PSVersionTable.PSEdition -ne 'Core' -or [string]::IsNullOrEmpty($env:AIRBRIDGE_PACKAGE_DIR)) {
		$entry = Join-Path $env:AIRBRIDGE_PACKAGE_DIR 'AirBridge.cmd'
		$originalModulePath = $env:PSModulePath
		try {
			# Reproduce the inherited module path from the PowerShell 7 parent.
			$env:PSModulePath = Join-Path $PSHOME Modules
			$output = & $entry test
			$LASTEXITCODE | Should -Be 0
			$output | Should -Contain 'Package OK.'
		} finally {
			$env:PSModulePath = $originalModulePath
		}
	}

	It 'rejects missing, empty and changed files but permits edited valid XML' -Skip:([string]::IsNullOrEmpty($env:AIRBRIDGE_PACKAGE_DIR)) {
		$copy = Join-Path $TestDrive 'edited package'
		Copy-Item -LiteralPath $env:AIRBRIDGE_PACKAGE_DIR -Destination $copy -Recurse
		$paths = Get-AirBridgePaths $copy
		Set-Content -LiteralPath (Join-Path $paths.Config 'aircast.xml') -Value '<aircast><common/></aircast>' -Encoding UTF8
		(Test-AirBridgePackage $paths).Ok | Should -BeTrue
		Set-Content -LiteralPath (Join-Path $paths.Config 'aircast.xml') -Value '<airupnp/>'
		Clear-Content -LiteralPath (Join-Path $paths.Bin 'aircast-static.exe')
		Add-Content -LiteralPath (Join-Path $paths.Root 'AirBridge.cmd') -Value 'rem changed'
		$check = Test-AirBridgePackage $paths
		$check.Missing | Should -Contain 'bin/aircast-static.exe'
		$check.Invalid | Should -Contain 'AirBridge.cmd'
		$check.Invalid | Should -Contain 'config/aircast.xml'
	}

	It 'does not overwrite a task belonging to another installation' {
		InModuleScope AirBridge.Core {
			function Get-ScheduledTask {
				param($TaskPath,$ErrorAction)
				@{TaskName='AirBridge-test';Description='AirBridge-test';Actions=@(@{WorkingDirectory='old'})}
			}
			{ Get-AirBridgeOwnedTask @{Root='new'} 'AirBridge-test' } | Should -Throw '*different task*'
			Get-AirBridgeOwnedTask @{Root='old'} 'AirBridge-test' | Should -Not -BeNullOrEmpty
		}
	}

	It 'only updates and removes rules belonging to this executable' {
		InModuleScope AirBridge.Core {
			function Get-NetFirewallRule {
				param($PolicyStore,$ErrorAction)
				@{Name='test';Group='AirBridge'}
			}
			function Get-NetFirewallApplicationFilter {
				param($ErrorAction)
				@{Program=(Join-Path $TestDrive 'aircast-static.exe')}
			}
			function Set-NetFirewallRule { param($Enabled,$Direction,$Action,$Profile,$ErrorAction) $Profile }
			function Remove-NetFirewallRule { param($ErrorAction) 'removed' }
			$paths = @{Bin=$TestDrive}
			{ Set-AirBridgeRule $paths upnp test -Remove } | Should -Throw '*different firewall rule*'
			Set-AirBridgeRule $paths cast test | Should -Be 'Private'
			Set-AirBridgeRule $paths cast test -Remove | Should -Be 'removed'
		}
	}
}
