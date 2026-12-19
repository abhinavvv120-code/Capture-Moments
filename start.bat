@echo off
title CaptureMoments - Photographer Booking System
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  if exist "%USERPROFILE%\scoop\apps\nodejs-lts\current\node.exe" (
    set "PATH=%USERPROFILE%\scoop\apps\nodejs-lts\current;%USERPROFILE%\scoop\apps\nodejs-lts\current\bin;%PATH%"
  )
)

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo [ERROR] Node.js is not installed on this computer yet.
  echo Please install Node.js LTS from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First-time setup: installing required packages...
  call npm install
  if %errorlevel% neq 0 (
    echo [ERROR] Package installation failed. Check your internet connection.
    pause
    exit /b 1
  )
)

echo.
echo Starting CaptureMoments on http://localhost:3000 ...
echo Keep this window open while using the website. Press Ctrl+C to stop.
echo.
start "" "http://localhost:3000"
call npm start
pause
