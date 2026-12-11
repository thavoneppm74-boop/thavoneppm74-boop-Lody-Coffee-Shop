@echo off
chcp 65001 >nul
setlocal disabledelayedexpansion
title Sabaidee Lody ^& Café Shop - Launcher

pushd "%~dp0"
setlocal enabledelayedexpansion

if defined SABAIDEE_PORT (set "PORT=!SABAIDEE_PORT!") else (set "PORT=3001")
set "APP_URL=http://localhost:!PORT!"

:: Ensure Node.js is available
where node >nul 2>nul
if errorlevel 1 (
    set "PATH=!PATH!;C:\Program Files\nodejs\;%LocalAppData%\Programs\nodejs\"
)
where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo [ERROR] Node.js was not found on this computer.
    echo Please run Install-Sabaidee-Lody-Cafe-Shop.bat first.
    echo.
    pause
    popd
    exit /b 1
)

:: Install dependencies if missing
if not exist "node_modules" (
    echo [Sabaidee Lody ^& Café Shop] node_modules not found. Installing dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo [Sabaidee Lody ^& Café Shop] Retrying with --legacy-peer-deps...
        call npm install --legacy-peer-deps --no-audit --no-fund
    )
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        popd
        exit /b 1
    )
)

:: Check if dist is missing OR source files were updated (pure Node check, no PowerShell needed)
set "NEED_BUILD=0"
if not exist "dist\index.html" (
    set "NEED_BUILD=1"
) else (
    node -e "const fs=require('fs'),p=require('path');const t=fs.statSync('dist/index.html').mtimeMs;const walk=(d)=>{if(!fs.existsSync(d))return false;const s=fs.statSync(d);if(s.isFile())return s.mtimeMs>t;for(const f of fs.readdirSync(d)){if(walk(p.join(d,f)))return true;}return false;};process.exit(['src','index.html','public','firebase-applet-config.json'].some(walk)?2:0);" >nul 2>nul
    if errorlevel 2 set "NEED_BUILD=1"
)

if "!NEED_BUILD!"=="1" (
    node "server.mjs" --stop --port=!PORT! >nul 2>nul
    if exist "dist" rmdir /s /q "dist"
    echo [Sabaidee Lody ^& Café Shop] Building latest version...
    if exist "node_modules\vite\bin\vite.js" (
        node "node_modules\vite\bin\vite.js" build
        if errorlevel 1 (
            if exist "node_modules\esbuild\install.js" (
                echo [Sabaidee Lody ^& Café Shop] Finalizing esbuild binary and retrying build...
                node "node_modules\esbuild\install.js"
                node "node_modules\vite\bin\vite.js" build
            )
        )
    ) else (
        call npm run build
    )
    if errorlevel 1 (
        echo [ERROR] Build failed.
        pause
        popd
        exit /b 1
    )
)

:: Start or reuse detached hidden background server using pure Node
node "server.mjs" --daemon --port=!PORT!
if errorlevel 1 (
    echo.
    pause
    popd
    exit /b 1
)

:: Open browser (server stays alive in background even after this window closes so Refresh F5 always works!)
start "" "!APP_URL!"

echo.
echo ============================================================
echo   Sabaidee Lody ^& Café Shop is RUNNING in the background!
echo ============================================================
echo   Local:    !APP_URL!
for /f "delims=" %%i in ('node -e "const os=require('os');for(const e of Object.values(os.networkInterfaces())){for(const x of e||[]){if(x.family==='IPv4'&&!x.internal)console.log(x.address);}}"') do (
    echo   Wi-Fi:    http://%%i:!PORT!  ^(Phone / Tablet / Other PC^)
)
echo ------------------------------------------------------------
echo   Safe to close this window - Refresh (F5) will keep working!
echo   To stop the server later, run Stop-Sabaidee-Lody-Cafe-Shop.bat
echo ============================================================
timeout /t 4 >nul

popd
endlocal
endlocal
