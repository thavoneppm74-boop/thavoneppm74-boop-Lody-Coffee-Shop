@echo off
chcp 65001 >nul
setlocal disabledelayedexpansion
title Lody Coffee Shop - Free Online Deploy (Firebase Hosting)

pushd "%~dp0"
setlocal enabledelayedexpansion

echo.
echo ============================================================
echo   Lody Coffee Shop - Free Online Website Deploy
echo   Target: https://lody-coffee-shop-ltd.web.app (Free Spark Plan)
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    set "PATH=!PATH!;C:\Program Files\nodejs\;%LocalAppData%\Programs\nodejs\"
)
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please run Install-Sabaidee-Lody-Cafe-Shop.bat first.
    pause
    popd
    exit /b 1
)

if not exist "node_modules" (
    echo [1/4] Installing dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        call npm install --legacy-peer-deps --no-audit --no-fund
    )
)

echo [2/4] Building production app...
if exist "dist" rmdir /s /q "dist"
if exist "node_modules\vite\bin\vite.js" (
    node "node_modules\vite\bin\vite.js" build
) else (
    call npm run build
)
if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    popd
    exit /b 1
)

echo.
echo [3/4] Checking Firebase CLI login (using your Google owner account)...
call npx --yes firebase-tools login:list 2>nul | findstr /R /C:"@" >nul
if errorlevel 1 (
    echo Opening browser to sign in to Google for Firebase Hosting (free, no billing needed)...
    call npx --yes firebase-tools login
    if errorlevel 1 (
        echo [ERROR] Firebase login was cancelled or failed.
        pause
        popd
        exit /b 1
    )
)

echo.
echo [4/4] Publishing to https://lody-coffee-shop-ltd.web.app ...
call npx --yes firebase-tools deploy --only hosting,firestore:rules --project lody-coffee-shop-ltd
if errorlevel 1 (
    echo.
    echo [WARN] Could not deploy firestore:rules automatically, retrying hosting only...
    call npx --yes firebase-tools deploy --only hosting --project lody-coffee-shop-ltd
)
if errorlevel 1 (
    echo.
    echo [ERROR] Deploy failed. Make sure you logged in with souksakhonecoffeeshop@gmail.com
    echo         and Firebase Hosting is enabled on project lody-coffee-shop-ltd.
    pause
    popd
    exit /b 1
)

echo.
echo ============================================================
echo   SUCCESS! Your online store and staff portal are LIVE:
echo   - Public & Staff URL : https://lody-coffee-shop-ltd.web.app
echo   - Customer Menu Link : https://lody-coffee-shop-ltd.web.app/?order=1
echo   - No Cloud Run billing required!
echo ============================================================
echo.
start "" "https://lody-coffee-shop-ltd.web.app"
pause
popd
endlocal
endlocal
