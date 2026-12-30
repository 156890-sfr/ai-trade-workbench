@echo off
cd /d "%~dp0"
echo ===============================================
echo  AI Trade Workbench - local start
echo ===============================================
where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [1/3] Node.js is NOT installed on this computer.
  echo Go to https://nodejs.org , download the LTS version, install it,
  echo then double-click this file again.
  echo.
  pause
  exit /b 1
)
echo Node:
node -v
echo npm:
npm -v
if not exist package.json (
  echo.
  echo [ERROR] package.json not found in this folder.
  echo This file must be placed INSIDE the extracted AI-Trade-Workbench
  echo folder, next to package.json, then double-click it there.
  echo Do NOT run it from Downloads or from system32.
  echo.
  pause
  exit /b 1
)
if not exist node_modules\.bin\concurrently (
  echo.
  echo [2/3] Installing dependencies, 1-3 minutes. Do not close this window...
  call npm install
  if errorlevel 1 (
    echo.
    echo Install failed, retrying with the China mirror...
    call npm install --registry=https://registry.npmmirror.com
  )
)
if not exist node_modules\.bin\concurrently (
  echo.
  echo [ERROR] Dependencies still not installed, concurrently is missing.
  echo Please screenshot this window and send it to Harbor.
  echo.
  pause
  exit /b 1
)
echo.
echo [3/3] Starting the workbench...
echo Frontend: http://localhost:5173
echo API:      http://localhost:5189
echo After login, go to Settings - Account Security and change the password,
echo then delete the sample and [TEST] data.
echo To stop: just close this black window.
echo.
timeout /t 5 /nobreak >nul
start "" http://localhost:5173
call npm run dev
pause
