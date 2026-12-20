@echo off
setlocal
cd /d "%~dp0"
start "CaptureMoments server" cmd /k node server\server.js
timeout /t 2 /nobreak > nul
start "" http://localhost:3000
endlocal
