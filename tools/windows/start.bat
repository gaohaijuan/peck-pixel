@echo off
chcp 65001 >nul
set "mode="
if /i "%~1"=="--real" set "mode=-Real"
if /i "%~1"=="--server-only" set "mode=-ServerOnly"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %mode%
exit /b %errorlevel%
