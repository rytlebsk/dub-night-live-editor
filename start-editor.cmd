@echo off
chcp 65001 >nul
title Dub Night Live Editor
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Install it from https://nodejs.org & pause & exit /b 1)
node server.js %*
pause
