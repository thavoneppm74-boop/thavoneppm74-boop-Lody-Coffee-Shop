@echo off
chcp 65001 >nul
setlocal disabledelayedexpansion
title Sabaidee Lody ^& Café Shop - Automated Installer

pushd "%~dp0"
set "APP_DIR=%CD%"
setlocal enabledelayedexpansion

if defined SABAIDEE_PORT (set "PORT=!SABAIDEE_PORT!") else (set "PORT=3001")

echo.
echo ============================================================
echo   Sabaidee Lody ^& Café Shop - 1-Click Local Installer
echo ============================================================
echo   Folder: !APP_DIR!
echo ============================================================
echo.

:: 1. Check Node.js
where node >nul 2>nul
if errorlevel 1 (
    echo [1/5] Node.js not found. Attempting automatic install via winget...
    where winget >nul 2>nul
    if not errorlevel 1 (
        winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
        set "PATH=!PATH!;C:\Program Files\nodejs\;%LocalAppData%\Programs\nodejs\"
    )
)

where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo [ERROR] Node.js LTS is required but could not be installed automatically.
    echo Please download and install Node.js LTS from:
    echo   https://nodejs.org
    echo Then run Install-Sabaidee-Lody-Cafe-Shop.bat again.
    echo.
    pause
    popd
    exit /b 1
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [1/5] Node.js detected: !NODE_VER!

:: Default installation options (customized by Setup Wizard popup below)
set "OPT_DESKTOP=1"
set "OPT_STARTMENU=1"
set "OPT_TASKBAR=1"
set "OPT_STARTUP=1"
set "OPT_FIREWALL=1"
set "OPT_LAUNCH=1"
set "OPT_CANCELLED=0"

if exist "server.mjs" (
    echo.
    echo Opening Setup Options window ^(choose Desktop / Start Menu / Taskbar / Startup / Firewall^)...
    set "WIZ_FILE=%TEMP%\sabaidee_lody_opts_%RANDOM%.txt"
    node "server.mjs" --setup-wizard "--out=!WIZ_FILE!"
    if exist "!WIZ_FILE!" (
        for /f "usebackq tokens=1,2 delims==" %%a in ("!WIZ_FILE!") do (
            set "%%a=%%b"
        )
        del /f /q "!WIZ_FILE!" >nul 2>nul
    )
)

if "!OPT_CANCELLED!"=="1" (
    echo.
    echo Installation cancelled by user.
    popd
    exit /b 0
)

echo.
echo Selected options:
echo   - Desktop shortcut    : !OPT_DESKTOP!
echo   - Start Menu shortcut : !OPT_STARTMENU!
echo   - Taskbar pin helper  : !OPT_TASKBAR!
echo   - Windows Startup     : !OPT_STARTUP!
echo   - Wi-Fi QR Firewall   : !OPT_FIREWALL!
echo   - Launch after setup  : !OPT_LAUNCH!

:: Stop any previously running Sabaidee Lody & Cafe Shop server (never touches other apps)
if exist "server.mjs" (
    node "server.mjs" --stop --port=!PORT! >nul 2>nul
    node "server.mjs" --stop --port=3000 >nul 2>nul
)

:: Ensure firebase-applet-config.json matches lody-coffee-shop-ltd
if exist "src\config\firebase-lody.json" (
    copy /Y "src\config\firebase-lody.json" "firebase-applet-config.json" >nul
)

:: 2. Prepare .env if needed
if not exist ".env" (
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo [2/5] Created .env from .env.example
    ) else (
        echo [2/5] No .env.example found - skipping .env setup.
    )
) else (
    echo [2/5] Existing .env file kept.
)

:: 3. Install npm dependencies (auto-fallback to --legacy-peer-deps if needed)
echo.
echo [3/5] Installing packages (npm install)...
call npm install --no-audit --no-fund
if errorlevel 1 (
    echo.
    echo [3/5] Retrying with --legacy-peer-deps...
    call npm install --legacy-peer-deps --no-audit --no-fund
)
if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Check your internet connection and try again.
    echo.
    pause
    popd
    exit /b 1
)

:: 4. Clean stale dist and build production bundle (call vite.js directly via Node to bypass Windows .bin\vite.cmd & bug)
echo.
echo [4/5] Building Sabaidee Lody ^& Café Shop app (Firebase: lody-coffee-shop-ltd)...
if exist "dist" rmdir /s /q "dist"
if exist "node_modules\vite\bin\vite.js" (
    node "node_modules\vite\bin\vite.js" build
    if errorlevel 1 (
        if exist "node_modules\esbuild\install.js" (
            echo [4/5] Finalizing esbuild binary and retrying build...
            node "node_modules\esbuild\install.js"
            node "node_modules\vite\bin\vite.js" build
        )
    )
) else (
    call npm run build
)
if errorlevel 1 (
    echo.
    echo [ERROR] Build failed. Please inspect the error message above.
    echo TIP: If your folder name contains "^&", try renaming the folder to "SabaideeLodyCafeShop"
    echo      and run Install-Sabaidee-Lody-Cafe-Shop.bat again.
    echo.
    pause
    popd
    exit /b 1
)

:: 5. Apply chosen shortcuts, Startup auto-server & Windows Firewall rule
echo.
echo [5/5] Applying selected shortcuts ^& network settings...
set "SC_FLAGS="
if "!OPT_DESKTOP!"=="1" (set "SC_FLAGS=!SC_FLAGS! --desktop") else (set "SC_FLAGS=!SC_FLAGS! --no-desktop")
if "!OPT_STARTMENU!"=="1" (set "SC_FLAGS=!SC_FLAGS! --startmenu") else (set "SC_FLAGS=!SC_FLAGS! --no-startmenu")
if "!OPT_TASKBAR!"=="1" (set "SC_FLAGS=!SC_FLAGS! --taskbar") else (set "SC_FLAGS=!SC_FLAGS! --no-taskbar")
if "!OPT_STARTUP!"=="1" (set "SC_FLAGS=!SC_FLAGS! --startup") else (set "SC_FLAGS=!SC_FLAGS! --no-startup")
if "!OPT_FIREWALL!"=="1" (set "SC_FLAGS=!SC_FLAGS! --firewall") else (set "SC_FLAGS=!SC_FLAGS! --no-firewall")

node "server.mjs" --install-shortcuts --port=!PORT! !SC_FLAGS!
if errorlevel 1 (
    if "!OPT_DESKTOP!"=="1" (
        echo [WARN] Falling back to Desktop URL shortcut...
        set "FB_DESK=%USERPROFILE%\Desktop"
        if not exist "!FB_DESK!" if exist "%USERPROFILE%\OneDrive\Desktop" set "FB_DESK=%USERPROFILE%\OneDrive\Desktop"
        > "!FB_DESK!\Sabaidee Lody & Café Shop.url" echo [InternetShortcut]
        >> "!FB_DESK!\Sabaidee Lody & Café Shop.url" echo URL=http://localhost:!PORT!
    )
)

echo.
echo ============================================================
echo   Installation Complete!
echo   - App URL     : http://localhost:!PORT!
echo   - Icon Name   : Sabaidee Lody ^& Café Shop
echo   - Start/Stop  : Start-Sabaidee-Lody-Cafe-Shop-Local.bat / Stop-Sabaidee-Lody-Cafe-Shop.bat
echo   - Wi-Fi QR Fix: Allow-WiFi-QR-Firewall.bat (if phone cannot connect)
echo ============================================================
echo.

if "!OPT_LAUNCH!"=="0" (
    echo Done! Double-click "Sabaidee Lody & Café Shop" or Start-Sabaidee-Lody-Cafe-Shop-Local.bat when ready.
    pause
    popd
    exit /b 0
)

call "Start-Sabaidee-Lody-Cafe-Shop-Local.bat"
popd
endlocal
endlocal
