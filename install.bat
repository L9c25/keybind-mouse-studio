@echo off
setlocal
title Keybind ^& Mouse Studio - Installer

set "DEST=%APPDATA%\Adobe\CEP\extensions\com.keybindmouse.studio"

if exist "%~dp0plugin\CSXS\manifest.xml" (
    set "PAYLOAD=%~dp0plugin"
) else (
    set "PAYLOAD=%~dp0"
)

echo ========================================================
echo   Keybind ^& Mouse Studio - AE ^& Premiere Pro Installer
echo ========================================================
echo.
echo [1/3] Installing extension files...
if exist "%DEST%" rmdir /s /q "%DEST%"
mkdir "%DEST%" >nul 2>&1

xcopy "%PAYLOAD%\CSXS" "%DEST%\CSXS\" /E /I /Y /Q >nul
xcopy "%PAYLOAD%\client" "%DEST%\client\" /E /I /Y /Q >nul
xcopy "%PAYLOAD%\host" "%DEST%\host\" /E /I /Y /Q >nul
xcopy "%PAYLOAD%\assets" "%DEST%\assets\" /E /I /Y /Q >nul
if exist "%PAYLOAD%\version.json" copy /Y "%PAYLOAD%\version.json" "%DEST%\version.json" >nul
if exist "%PAYLOAD%\.debug" copy /Y "%PAYLOAD%\.debug" "%DEST%\.debug" >nul

echo [2/3] Enabling Adobe CEP unsigned extensions (PlayerDebugMode)...
for %%V in (9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26) do (
    reg add "HKCU\Software\Adobe\CSXS.%%V" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
)

echo [3/3] Verifying installation...
if exist "%DEST%\CSXS\manifest.xml" (
    echo.
    echo [OK] Keybind ^& Mouse Studio installed successfully!
    echo      Location: %DEST%
    echo.
    echo Next steps:
    echo   1. Restart Adobe After Effects and/or Premiere Pro.
    echo   2. Open: Window ^> Extensions ^> Keybind ^& Mouse Studio
    echo.
) else (
    echo.
    echo [ERROR] Installation failed. Please make sure you extracted the entire ZIP first.
    echo.
)
pause
