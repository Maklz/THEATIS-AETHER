@echo off
title Theatis Cyber Intelligence Launcher
echo ===================================================
echo Starting Theatis Cyber Intelligence Engine
echo ===================================================
echo.

:: Check if Node.js is installed
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [Error] Node.js is not installed!
    echo Please install Node.js from https://nodejs.org
    echo.
    pause
    exit /b
)

:: Check if node_modules exists, if not run npm install
if not exist node_modules (
    echo [System] node_modules folder is missing. Installing dependencies...
    call npm install
)

echo.
echo [System] Starting local server (tsx server.ts) on port 3000...
echo.
echo Open http://localhost:3000 in your browser.
echo Press Ctrl+C in this window to stop the server.
echo.

call npm run dev

pause
