@echo off
rem SPDX-License-Identifier: MIT
rem Copyright (c) 2026 tzzs
rem
rem Double-click entry point. Arguments are passed straight through:
rem   AirBridge.cmd status
rem   AirBridge.cmd start -Engine upnp
rem   AirBridge.cmd install -Firewall
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirBridge.ps1" %*
exit /b %ERRORLEVEL%
