@echo off
cd /d "%~dp0"
title Backend demo
chcp 65001 >nul
echo.
echo 正在结束占用 3001 端口的进程（避免 EADDRINUSE）...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
timeout /t 1 /nobreak >nul
echo.
echo 正在启动后端...
call npm.cmd start
echo.
pause
