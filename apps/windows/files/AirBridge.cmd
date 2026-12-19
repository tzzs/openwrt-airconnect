@echo off
rem SPDX-License-Identifier: MIT
setlocal
rem Let Windows PowerShell build its own module path, even when launched from pwsh.
set "PSModulePath="
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirBridge.ps1" %*
set "rc=%ERRORLEVEL%"
if not "%rc%"=="0" if "%~1"=="" if not defined CI pause
exit /b %rc%
