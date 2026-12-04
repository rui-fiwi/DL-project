@echo off
setlocal
cd /d "%~dp0"
title AERIS Rescue AR - Install

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found.
  echo Install the current Node.js LTS release from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js LTS and run this file again.
  pause
  exit /b 1
)

echo Installing AERIS dependencies...
call npm install
if errorlevel 1 (
  echo Dependency installation failed.
  pause
  exit /b 1
)

echo Building the browser package...
call npm run build
if errorlevel 1 (
  echo The production build failed.
  pause
  exit /b 1
)

echo.
echo AERIS is installed and ready.
echo Run RUN_AERIS.bat to launch the app.
if not defined AERIS_AUTOMATED pause
