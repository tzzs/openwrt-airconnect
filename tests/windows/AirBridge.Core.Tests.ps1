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

    It 'passes when the launcher and both engines are present' {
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
        $result.Ok | Should -BeTrue
        $result.Missing | Should -BeNullOrEmpty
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
        $arguments | Should -Be '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\AirBridge\AirBridge.ps1" start -Engine cast'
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
