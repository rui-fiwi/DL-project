@echo off
setlocal
cd /d "%~dp0"
title AERIS Rescue AR - Package Builder

where powershell >nul 2>&1
if errorlevel 1 (
  echo Windows PowerShell was not found.
  pause
  exit /b 1
)

python "%~dp0tools\generate_pdfs.py"
if errorlevel 1 (
  echo PDF generation failed.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\make-package.ps1"
if errorlevel 1 (
  echo Package creation failed.
  pause
  exit /b 1
)

echo.
echo Package created in the release folder.
pause
