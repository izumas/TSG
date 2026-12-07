@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0autostart-task.ps1" register
echo.
pause
