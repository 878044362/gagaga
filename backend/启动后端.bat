@echo off
cd /d "%~dp0"
title 会议系统-后端
echo.
echo 【重要】请先关掉以前打开的后端黑窗口，否则端口可能被占用。
echo.
echo 按任意键开始启动后端...
pause

echo.
call npm.cmd start

echo.
echo 后端已退出。按任意键关闭。
pause
