@echo off
setlocal
cd /d "%~dp0"
title AERIS Rescue AR - Launcher

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found.
  echo Install the current Node.js LTS release from https://nodejs.org/ and run INSTALL_AERIS.bat.
  pause
  exit /b 1
)

if not exist "node_modules\three\package.json" (
  echo First run detected. Installing dependencies...
  set "AERIS_AUTOMATED=1"
  call "%~dp0INSTALL_AERIS.bat"
  if errorlevel 1 exit /b 1
)

if not exist "dist\index.html" (
  echo Building the browser package...
  call npm run build
  if errorlevel 1 (
    echo The production build failed.
    pause
    exit /b 1
  )
)

echo Starting the AERIS telemetry server...
timeout /t 2 /nobreak >nul
start "" "http://localhost:8080"

echo AERIS is running at http://localhost:8080
echo Close this window to stop the app.
call npm run server
