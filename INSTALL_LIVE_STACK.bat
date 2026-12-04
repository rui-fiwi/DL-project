@echo off
setlocal
cd /d "%~dp0"
title AERIS Live Stack - Install

where python >nul 2>&1
if errorlevel 1 (
  echo Python 3.10 or newer was not found.
  echo Install Python from https://www.python.org/ and run this file again.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" python -m venv .venv
call .venv\Scripts\python.exe -m pip install -r python\requirements.txt
if errorlevel 1 (
  echo YOLO inference dependencies failed to install.
  pause
  exit /b 1
)

echo Live YOLO stack installed.
pause
