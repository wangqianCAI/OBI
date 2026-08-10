@echo off
setlocal

cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [BrowserOS] Node.js 22.16 or newer is required.
  echo [BrowserOS] Install Node.js, then run this file again.
  echo.
  pause
  exit /b 1
)

node "extensions\browseros\bin\browseros-windows-bootstrap.mjs" %*
set "BROWSEROS_EXIT_CODE=%ERRORLEVEL%"

if not "%BROWSEROS_EXIT_CODE%"=="0" (
  echo.
  echo [BrowserOS] Startup failed. Review the error above, then run this file again.
  pause
)

exit /b %BROWSEROS_EXIT_CODE%
