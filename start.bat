@echo off
setlocal
cd /d "%~dp0"
echo CaptureMoments - laptop server
echo.
echo 1. Make sure .env has ADMIN_EMAILS with the 8 members' emails.
echo 2. The server window will print:
echo      On this laptop:  http://localhost:3000
echo      Teammates on the same Wi-Fi: http://YOUR-LAPTOP-IP:3000
echo 3. If Windows Firewall asks about Node.js, click Allow.
echo 4. Keep the laptop plugged in and the server window open.
echo    Press Ctrl+C in the server window to stop.
echo.
start "CaptureMoments server" cmd /k node server\server.js
timeout /t 2 /nobreak > nul
start "" http://localhost:3000
endlocal
