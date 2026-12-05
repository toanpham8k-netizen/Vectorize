@echo off
chcp 65001 >nul
title VectorCraft Studio — Pixel to Vector
echo ========================================================
echo   VectorCraft Studio dang khoi dong tai:
echo   http://127.0.0.1:8088
echo   (Hoac ban cung co the mo truc tiep file index.html)
echo ========================================================
start "" "http://127.0.0.1:8088"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port 8088
