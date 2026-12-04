@echo off
setlocal
cd /d "%~dp0"
title AERIS Drone Agent

where python >nul 2>&1
if errorlevel 1 (
  echo Python 3 was not found.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo Creating the drone agent environment...
  python -m venv .venv
  call .venv\Scripts\python.exe -m pip install -r requirements.txt
)

if not exist ".env" (
  copy .env.example .env >nul
  echo Created drone\.env. Set the vehicle, server, camera, and identity values before continuing.
  notepad .env
)

call .venv\Scripts\python.exe agent.py
pause
