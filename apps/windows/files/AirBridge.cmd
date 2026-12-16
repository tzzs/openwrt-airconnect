@echo off
rem SPDX-License-Identifier: MIT
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirBridge.ps1" %*
set "rc=%ERRORLEVEL%"
if not "%rc%"=="0" if "%~1"=="" if not defined CI pause
exit /b %rc%
