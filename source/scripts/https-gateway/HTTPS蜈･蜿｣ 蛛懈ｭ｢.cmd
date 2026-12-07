@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0https-gateway.ps1" stop
echo.
pause
