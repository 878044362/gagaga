@echo off
cd /d "%~dp0"
title 查 3001 端口
echo.
echo ===== 占用 3001 端口的连接（最后一列是 PID）=====
echo.
netstat -ano | findstr ":3001"
if errorlevel 1 echo 当前没有包含 :3001 的行（可能没有程序在监听）。
echo.
echo 窗口会保持打开，看完后在窗口里输入 exit 回车，或点右上角 X 关闭。
echo.
cmd /k
