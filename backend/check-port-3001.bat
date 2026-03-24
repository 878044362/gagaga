@echo off
REM If double-click does nothing or window closes too fast, use this file (English name).
cd /d "%~dp0"
title Check port 3001
color 07
echo.
echo ========== Lines that contain :3001 ==========
echo Last column is PID (process id). Note all different numbers.
echo.
netstat -ano | findstr ":3001"
if errorlevel 1 (
  echo No match. Maybe nothing is listening on 3001 now.
)
echo.
echo ========== Window stays OPEN. Close it with the X or type: exit ==========
cmd /k
