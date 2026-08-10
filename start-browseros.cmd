@echo off
setlocal

cd /d "%~dp0"

where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo [BrowserOS] Windows PowerShell 5 or newer is required.
  echo.
  pause
  exit /b 1
)

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "extensions\browseros\bin\browseros-windows-prerequisites.ps1" %*
set "BROWSEROS_EXIT_CODE=%ERRORLEVEL%"

if not "%BROWSEROS_EXIT_CODE%"=="0" (
  echo.
  echo [BrowserOS] Startup failed. Review the error above, then run this file again.
  pause
)

exit /b %BROWSEROS_EXIT_CODE%
