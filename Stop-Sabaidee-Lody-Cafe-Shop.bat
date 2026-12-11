@echo off
chcp 65001 >nul
setlocal disabledelayedexpansion
title Sabaidee Lody ^& Café Shop - Stop Server

pushd "%~dp0"
setlocal enabledelayedexpansion

if defined SABAIDEE_PORT (set "PORT=!SABAIDEE_PORT!") else (set "PORT=3001")

where node >nul 2>nul
if errorlevel 1 (
    set "PATH=!PATH!;C:\Program Files\nodejs\;%LocalAppData%\Programs\nodejs\"
)

echo.
where node >nul 2>nul
if not errorlevel 1 (
    node "server.mjs" --stop --port=!PORT!
    node "server.mjs" --stop --port=3000 >nul 2>nul
) else (
    if exist ".sabaidee-lody-cafe.pid" (
        set "SERVER_PID="
        set /p SERVER_PID=<".sabaidee-lody-cafe.pid"
        if defined SERVER_PID taskkill /PID !SERVER_PID! /F >nul 2>nul
        del /f /q ".sabaidee-lody-cafe.pid" >nul 2>nul
    )
    echo [Sabaidee Lody ^& Café Shop] Stop attempted.
)
echo   (To start again later, double-click Start-Sabaidee-Lody-Cafe-Shop-Local.bat)
echo.
timeout /t 3 >nul

popd
endlocal
endlocal
