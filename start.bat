@echo off
title CaptureMoments V3
cd /d "%~dp0"

echo ============================================
echo   CaptureMoments V3 - Photographer Booking
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or not on PATH.
  echo Please install Node.js 18 or newer from https://nodejs.org
  echo then double-click start.bat again.
  echo.
  pause
  exit /b 1
)

if "%PORT%"=="" set PORT=3000

echo Starting the server on http://localhost:%PORT% ...
echo Your browser will open in a moment.
echo Keep this window open while you use the app.
echo Press Ctrl+C here to stop the server.
echo.

REM Open the browser after a short delay so the server is listening first.
start "" /min cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:%PORT%"

node server.js

echo.
echo Server stopped.
pause
