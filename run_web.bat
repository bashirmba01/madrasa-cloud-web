@echo off
title Madrasa Cloud & Web System Launcher
cd /d "%~dp0"

echo.
echo =======================================================
echo   Institute Of Islamic Education (Girl's) Quetta
echo   ادارة العلوم الاسلامية للبنات كوئٹہ
echo   Cloud Web & Mobile Management System
echo =======================================================
echo.
echo Starting web server on your local network...
echo Mobile phones on the same Wi-Fi can also open this link!
echo.

start "" http://localhost:5173
npm.cmd run dev
pause
