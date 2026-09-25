@echo off
chcp 65001 >nul
title StepView 3D - 极速轻量3D图纸查看器

echo ===================================================
echo     StepView 3D - 极速轻量3D图纸查看器
echo     专为 .stp / .step / .stl / .obj 打造
echo ===================================================
echo.

set APP_DIR=%~dp0
set EXE_PATH=%APP_DIR%release\StepView3D-win32-x64\StepView3D.exe

if exist "%EXE_PATH%" (
    echo [正在启动独立版 StepView 3D 桌面程序...]
    start "" "%EXE_PATH%" %*
) else (
    echo [正在通过 Electron 启动 StepView 3D...]
    cd /d "%APP_DIR%"
    start "" npx electron . %*
)

exit
