@echo off
chcp 65001 >nul
cd /d %~dp0
where docker >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Docker not found. Please install Docker Desktop first, then run this again.
  pause
  exit /b 1
)
docker compose up -d
echo.
echo WAHA is running. Open http://localhost:3000 in your browser and scan the QR code with WhatsApp.
echo WAHA dashboard password (API key): bcda0e21655e75ebc15a5817440687c5
pause
