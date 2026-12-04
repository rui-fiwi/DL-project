@echo off
setlocal
cd /d "%~dp0"
title AERIS Live Stack

if not exist "node_modules\three\package.json" (
  call INSTALL_AERIS.bat
  if errorlevel 1 exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  call INSTALL_LIVE_STACK.bat
  if errorlevel 1 exit /b 1
)

echo Starting server-side YOLO inference on port 8090...
start "AERIS YOLO Inference" /D "%~dp0" cmd.exe /k .venv\Scripts\python.exe -m uvicorn python.inference_service:app --host 0.0.0.0 --port 8090
timeout /t 2 /nobreak >nul
start "" "http://localhost:8080"
echo Starting the live telemetry server. Close this window to stop it.
call npm run server
