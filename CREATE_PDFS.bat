@echo off
setlocal
cd /d "%~dp0"
title AERIS PDF Documentation
python tools\generate_pdfs.py
if errorlevel 1 (
  echo PDF generation failed.
  pause
  exit /b 1
)
echo PDFs created in the docs folder.
pause
