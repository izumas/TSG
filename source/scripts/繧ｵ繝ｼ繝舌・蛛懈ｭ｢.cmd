@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0dev-server.ps1" stop
echo.
pause
