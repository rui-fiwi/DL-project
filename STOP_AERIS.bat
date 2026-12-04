@echo off
setlocal
title AERIS Rescue AR - Stop
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":8080" ^| findstr "LISTENING"') do taskkill /PID %%P /T /F >nul 2>&1
echo AERIS telemetry server stopped if it was running.
pause
