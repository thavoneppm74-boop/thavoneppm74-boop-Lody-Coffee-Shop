@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title SabaiBistro ^& Cafe - Auto Deploy ^& Desktop App Installer

set "PROJECT_ID=restaurant-and-cafe-system"
set "APP_URL=https://restaurant-and-cafe-system.web.app"

echo ============================================================
echo   SabaiBistro ^& Cafe - Auto Firebase Hosting ^& Desktop Icon
echo   Project       : %PROJECT_ID%
echo   Permanent URL : %APP_URL%
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this computer.
  echo Please install Node.js 22 LTS from: https://nodejs.org
  echo After installing Node.js, double-click Install-SabaiBistro.bat again.
  echo.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo Detected Node.js %NODE_VER%

node -e "const p=process.versions.node.split('.').map(Number); if(p[0]<20 || (p[0]===20 && p[1]<19) || p[0]===21 || (p[0]===22 && p[1]<12)) process.exit(1);" >nul 2>&1
if errorlevel 1 (
  echo.
  echo [ERROR] Your Node.js version ^(%NODE_VER%^) is too old for Vite 8.
  echo Required: Node.js 20.19+ or Node.js 22 LTS from https://nodejs.org
  echo Please update Node.js, then run Install-SabaiBistro.bat again.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm was not found. Please reinstall Node.js LTS from: https://nodejs.org
  echo.
  pause
  exit /b 1
)

if not exist "package.json" (
  echo [ERROR] package.json not found.
  echo Please EXTRACT the ZIP file first, then run Install-SabaiBistro.bat inside the folder.
  echo.
  pause
  exit /b 1
)

echo.
echo [1/5] Installing packages ^(npm install^)...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo [WARN] Standard npm install hit an issue. Cleaning cache and retrying...
  if exist "package-lock.json" del /f /q "package-lock.json" >nul 2>&1
  call npm install --legacy-peer-deps --no-audit --no-fund --prefer-online
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed.
    echo Tips:
    echo  1. Make sure you extracted the ZIP to a short path like C:\SabaiBistro
    echo  2. Check your internet connection / antivirus and try again.
    pause
    exit /b 1
  )
)

echo.
echo [2/5] Building production app ^(npm run build^)...
call npm run build
if errorlevel 1 (
  echo.
  echo [ERROR] npm run build failed. Check the message above.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo [ERROR] Build finished but dist\index.html is missing.
  pause
  exit /b 1
)

echo.
echo [3/5] Preparing Firebase CLI ^& signing in...
set "FB_CMD="
where firebase >nul 2>&1
if not errorlevel 1 (
  set "FB_CMD=firebase"
) else (
  echo Installing Firebase CLI ^(one-time setup^)...
  call npm install -g firebase-tools --no-audit --no-fund --loglevel=error
  where firebase >nul 2>&1
  if not errorlevel 1 (
    set "FB_CMD=firebase"
  ) else (
    set "FB_CMD=npx --yes firebase-tools"
  )
)

set "HAS_PROJECT=0"
for /f "delims=" %%p in ('call %FB_CMD% projects:list 2^>nul ^| findstr /C:"%PROJECT_ID%"') do set "HAS_PROJECT=1"

if "%HAS_PROJECT%"=="0" (
  echo.
  echo [INFO] Current Firebase CLI account does not have access to %PROJECT_ID%.
  echo Clearing previous Firebase CLI login and opening browser...
  echo ^>^>^> PLEASE SIGN IN WITH: thaprovcoor@gmail.com ^<^<^<
  call %FB_CMD% logout >nul 2>&1
  call %FB_CMD% login
  if errorlevel 1 (
    echo [WARN] Browser login failed, trying code login mode...
    call %FB_CMD% login --no-localhost
    if errorlevel 1 (
      echo.
      echo [ERROR] Firebase login failed.
      goto :OFFER_LOCAL_FALLBACK
    )
  )
) else (
  echo Firebase CLI is signed in with access to %PROJECT_ID%.
)

echo.
echo [4/5] Deploying to Firebase Hosting ^(%PROJECT_ID%^)...
call %FB_CMD% use %PROJECT_ID% >nul 2>&1
call %FB_CMD% deploy --only hosting --project %PROJECT_ID%
if errorlevel 1 (
  echo.
  echo [ERROR] Firebase Hosting deploy failed.
  echo Please check:
  echo  1. You signed in with the Google account that owns project: %PROJECT_ID%
  echo     ^(Run "firebase logout" then re-run this installer if you picked the wrong Gmail^)
  echo  2. Click "Get started" in Firebase Hosting once:
  echo     https://console.firebase.google.com/project/%PROJECT_ID%/hosting
  echo  3. Enable Firebase Hosting API if needed:
  echo     https://console.cloud.google.com/apis/library/firebasehosting.googleapis.com?project=%PROJECT_ID%
  goto :OFFER_LOCAL_FALLBACK
)

echo.
echo [5/5] Checking URL ^& Creating Desktop Icons ^(SabaiBistro POS^)...
set "ICON_DIR=%LOCALAPPDATA%\SabaiBistro"
if not exist "%ICON_DIR%" mkdir "%ICON_DIR%"
if exist "%~dp0public\favicon.ico" (
  copy /Y "%~dp0public\favicon.ico" "%ICON_DIR%\sabaibistro.ico" >nul
) else if exist "%~dp0favicon.ico" (
  copy /Y "%~dp0favicon.ico" "%ICON_DIR%\sabaibistro.ico" >nul
)

set "ALT_URL=https://restaurant-and-cafe-system.firebaseapp.com"
set "OPEN_MODE=web"
set "FINAL_URL=%APP_URL%"

set "CHK_SCRIPT=%TEMP%\sb_check_url.ps1"
> "%CHK_SCRIPT%" echo $ErrorActionPreference = 'Stop'
>> "%CHK_SCRIPT%" echo try {
>> "%CHK_SCRIPT%" echo   $r = Invoke-WebRequest -Uri '%APP_URL%' -UseBasicParsing -TimeoutSec 8
>> "%CHK_SCRIPT%" echo   if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 400) { exit 0 }
>> "%CHK_SCRIPT%" echo } catch {}
>> "%CHK_SCRIPT%" echo try {
>> "%CHK_SCRIPT%" echo   $r2 = Invoke-WebRequest -Uri '%ALT_URL%' -UseBasicParsing -TimeoutSec 8
>> "%CHK_SCRIPT%" echo   if ($r2.StatusCode -ge 200 -and $r2.StatusCode -lt 400) { exit 2 }
>> "%CHK_SCRIPT%" echo } catch {}
>> "%CHK_SCRIPT%" echo exit 3

powershell -NoProfile -ExecutionPolicy Bypass -File "%CHK_SCRIPT%" >nul 2>&1
set "CHK_ERR=%ERRORLEVEL%"
if exist "%CHK_SCRIPT%" del /f /q "%CHK_SCRIPT%" >nul 2>&1

if "%CHK_ERR%"=="2" (
  echo [INFO] %APP_URL% was reset by network/ISP. Switching to %ALT_URL%
  set "FINAL_URL=%ALT_URL%"
) else if not "%CHK_ERR%"=="0" (
  echo [WARN] Cannot reach Firebase Hosting from this PC network ^(connection reset^).
  echo [INFO] Setting Desktop icon to launch Local Desktop App ^(http://localhost:4173^) automatically!
  set "OPEN_MODE=local"
)

set "LOCAL_BAT=%~dp0Start-SabaiBistro-Local.bat"
set "SB_FINAL_URL=%FINAL_URL%"
set "SB_OPEN_MODE=%OPEN_MODE%"
set "SB_LOCAL_BAT=%LOCAL_BAT%"
set "SB_WORK_DIR=%~dp0"
set "PS_SCRIPT=%TEMP%\sb_create_shortcut.ps1"
> "%PS_SCRIPT%" echo $appUrl = $env:SB_FINAL_URL
>> "%PS_SCRIPT%" echo $openMode = $env:SB_OPEN_MODE
>> "%PS_SCRIPT%" echo $localBat = $env:SB_LOCAL_BAT
>> "%PS_SCRIPT%" echo $workDir = $env:SB_WORK_DIR.TrimEnd('\')
>> "%PS_SCRIPT%" echo $desktop = [Environment]::GetFolderPath('Desktop')
>> "%PS_SCRIPT%" echo $localApp = $env:LOCALAPPDATA
>> "%PS_SCRIPT%" echo $pf = $env:ProgramFiles
>> "%PS_SCRIPT%" echo $pf86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
>> "%PS_SCRIPT%" echo $iconPath = Join-Path $localApp 'SabaiBistro\sabaibistro.ico'
>> "%PS_SCRIPT%" echo $candidates = New-Object System.Collections.Generic.List[string]
>> "%PS_SCRIPT%" echo if ($pf) { $candidates.Add((Join-Path $pf 'Google\Chrome\Application\chrome.exe')); $candidates.Add((Join-Path $pf 'Microsoft\Edge\Application\msedge.exe')) }
>> "%PS_SCRIPT%" echo if ($pf86) { $candidates.Add((Join-Path $pf86 'Google\Chrome\Application\chrome.exe')); $candidates.Add((Join-Path $pf86 'Microsoft\Edge\Application\msedge.exe')) }
>> "%PS_SCRIPT%" echo if ($localApp) { $candidates.Add((Join-Path $localApp 'Google\Chrome\Application\chrome.exe')) }
>> "%PS_SCRIPT%" echo $browser = $null
>> "%PS_SCRIPT%" echo foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { $browser = $c; break } }
>> "%PS_SCRIPT%" echo $shell = New-Object -ComObject WScript.Shell
>> "%PS_SCRIPT%" echo $startMenu = [Environment]::GetFolderPath('Programs')
>> "%PS_SCRIPT%" echo $lnkPath = Join-Path $desktop 'SabaiBistro POS.lnk'
>> "%PS_SCRIPT%" echo $sc = $shell.CreateShortcut($lnkPath)
>> "%PS_SCRIPT%" echo if ($openMode -eq 'local' -and (Test-Path $localBat)) {
>> "%PS_SCRIPT%" echo   $sc.TargetPath = $localBat
>> "%PS_SCRIPT%" echo   $sc.WorkingDirectory = $workDir
>> "%PS_SCRIPT%" echo } elseif ($browser) {
>> "%PS_SCRIPT%" echo   $sc.TargetPath = $browser
>> "%PS_SCRIPT%" echo   $sc.Arguments = '--app=' + $appUrl
>> "%PS_SCRIPT%" echo } else {
>> "%PS_SCRIPT%" echo   $sc.TargetPath = $appUrl
>> "%PS_SCRIPT%" echo }
>> "%PS_SCRIPT%" echo $sc.Description = 'SabaiBistro Cafe Management System'
>> "%PS_SCRIPT%" echo if (Test-Path $iconPath) { $sc.IconLocation = $iconPath + ',0' }
>> "%PS_SCRIPT%" echo $sc.Save()
>> "%PS_SCRIPT%" echo $smLnkPath = Join-Path $startMenu 'SabaiBistro POS.lnk'
>> "%PS_SCRIPT%" echo Copy-Item -Path $lnkPath -Destination $smLnkPath -Force -ErrorAction SilentlyContinue
>> "%PS_SCRIPT%" echo if (Test-Path $localBat) {
>> "%PS_SCRIPT%" echo   $localLnk = Join-Path $desktop 'SabaiBistro Local.lnk'
>> "%PS_SCRIPT%" echo   $sc2 = $shell.CreateShortcut($localLnk)
>> "%PS_SCRIPT%" echo   $sc2.TargetPath = $localBat
>> "%PS_SCRIPT%" echo   $sc2.WorkingDirectory = $workDir
>> "%PS_SCRIPT%" echo   $sc2.Description = 'SabaiBistro Local Desktop Mode'
>> "%PS_SCRIPT%" echo   if (Test-Path $iconPath) { $sc2.IconLocation = $iconPath + ',0' }
>> "%PS_SCRIPT%" echo   $sc2.Save()
>> "%PS_SCRIPT%" echo }

powershell -NoProfile -ExecutionPolicy Bypass -File "%PS_SCRIPT%" >nul 2>&1
set "PS_ERR=%ERRORLEVEL%"
if exist "%PS_SCRIPT%" del /f /q "%PS_SCRIPT%" >nul 2>&1

if not "%PS_ERR%"=="0" (
  echo [WARN] Creating fallback Desktop URL shortcut...
  set "FALLBACK_DESKTOP=%USERPROFILE%\Desktop"
  if not exist "!FALLBACK_DESKTOP!" if exist "%USERPROFILE%\OneDrive\Desktop" set "FALLBACK_DESKTOP=%USERPROFILE%\OneDrive\Desktop"
  > "!FALLBACK_DESKTOP!\SabaiBistro POS.url" echo [InternetShortcut]
  >> "!FALLBACK_DESKTOP!\SabaiBistro POS.url" echo URL=%FINAL_URL%
  if exist "%ICON_DIR%\sabaibistro.ico" >> "!FALLBACK_DESKTOP!\SabaiBistro POS.url" echo IconFile=%ICON_DIR%\sabaibistro.ico
  >> "!FALLBACK_DESKTOP!\SabaiBistro POS.url" echo IconIndex=0
)

echo.
echo ============================================================
echo   COMPLETE!
echo   Hosting URL 1      : %APP_URL%
echo   Hosting URL 2      : %ALT_URL%
echo   Local Desktop App  : http://localhost:4173 ^(SabaiBistro Local^)
echo   Desktop Icon       : SabaiBistro POS ^(created on Desktop^)
echo ============================================================
echo.
if "%OPEN_MODE%"=="local" goto :LAUNCH_LOCAL_APP
start "" "%FINAL_URL%"
pause
exit /b 0

:LAUNCH_LOCAL_APP
if exist "!LOCAL_BAT!" (
  call "!LOCAL_BAT!"
  exit /b 0
)
call npx vite preview --port 4173 --host --open --bypass-lock
exit /b 0

:OFFER_LOCAL_FALLBACK
echo.
echo ------------------------------------------------------------
echo Do you want to open SabaiBistro locally right now instead?
echo ^(Runs built app at http://localhost:4173 on this PC^)
echo ^(Make sure "localhost" is in Firebase Authorized domains^)
echo ------------------------------------------------------------
set /p "RUN_LOCAL=Type Y to start locally, or N to exit [Y/N]: "
if /I "%RUN_LOCAL%"=="Y" goto :LAUNCH_LOCAL_FROM_FALLBACK
pause
exit /b 1

:LAUNCH_LOCAL_FROM_FALLBACK
set "LOCAL_BAT=%~dp0Start-SabaiBistro-Local.bat"
if exist "!LOCAL_BAT!" (
  call "!LOCAL_BAT!"
  exit /b 0
)
echo Starting local server on http://localhost:4173 ...
call npx vite preview --port 4173 --host --open --bypass-lock
pause
exit /b 0
