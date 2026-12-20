@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24 LTS from https://nodejs.org/ and restart HandTS.
 pause
 exit /b 1
)
if not exist "node_modules\.bin\electron.cmd" (
 echo Installing Electron locally for HandTS...
 call npm.cmd install --include=dev --no-fund --no-audit
 if errorlevel 1 (
  pause
  exit /b 1
 )
)
call npm.cmd start
if errorlevel 1 pause
