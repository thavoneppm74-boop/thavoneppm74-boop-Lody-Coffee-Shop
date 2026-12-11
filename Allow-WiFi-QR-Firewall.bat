@echo off
chcp 65001 >nul
setlocal disabledelayedexpansion
title Sabaidee Lody ^& Café Shop - Allow Wi-Fi QR in Windows Firewall

pushd "%~dp0"
set "APP_DIR=%CD%"
setlocal enabledelayedexpansion

if defined SABAIDEE_PORT (set "PORT=!SABAIDEE_PORT!") else (set "PORT=3001")

echo.
echo ============================================================
echo   Sabaidee Lody ^& Café Shop - Open Windows Firewall for Wi-Fi QR Sharing
echo ============================================================
echo   This will ask Windows (UAC) for Administrator permission
echo   once so phones and tablets on the same Wi-Fi can scan the
echo   QR code and open port !PORT!.
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please run Install-Sabaidee-Lody-Cafe-Shop.bat first.
    echo.
    pause
    popd
    exit /b 1
)

node "server.mjs" --open-firewall --port=!PORT!
if errorlevel 1 (
    echo.
    echo [WARN] Firewall rule could not be added (or UAC was cancelled).
    echo        Right-click this file and choose "Run as administrator"
    echo        if your phone still cannot open the Wi-Fi QR link.
) else (
    echo.
    echo [OK] Windows Firewall rule updated for port !PORT!.
    echo      Your phone/tablet on the same Wi-Fi can now scan the QR code!
)

echo.
pause
popd
endlocal
endlocal
