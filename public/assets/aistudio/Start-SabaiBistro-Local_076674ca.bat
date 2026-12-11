@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title SabaiBistro Local Server Launcher

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 22 LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies first...
  call npm install --legacy-peer-deps --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo Building app first...
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

node -e "require('http').get('http://localhost:4173', r => process.exit(r.statusCode===200?0:1)).on('error', () => process.exit(1))" >nul 2>&1
if errorlevel 1 (
  echo Starting SabaiBistro local server on http://localhost:4173 ...
  if exist "node_modules\.bin\vite.cmd" (
    start "SabaiBistro Server" /min cmd /c "call node_modules\.bin\vite.cmd preview --port 4173 --host --bypass-lock"
  ) else (
    start "SabaiBistro Server" /min cmd /c "call npx vite preview --port 4173 --host --bypass-lock"
  )
)

set /a "WAIT_COUNT=0"
:WAIT_LOOP
node -e "require('http').get('http://localhost:4173', r => process.exit(r.statusCode===200?0:1)).on('error', () => process.exit(1))" >nul 2>&1
if not errorlevel 1 goto :OPEN_BROWSER
set /a "WAIT_COUNT+=1"
if %WAIT_COUNT% GEQ 15 goto :OPEN_BROWSER
ping -n 2 127.0.0.1 >nul
goto :WAIT_LOOP

:OPEN_BROWSER
set "CHROME_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "CHROME_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"

if defined CHROME_EXE (
  start "" "!CHROME_EXE!" --app=http://localhost:4173
) else (
  start "" "http://localhost:4173"
)
exit /b 0
