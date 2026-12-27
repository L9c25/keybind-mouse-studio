@echo off
setlocal
title Keybind ^& Mouse Studio - Uninstaller

set "DEST=%APPDATA%\Adobe\CEP\extensions\com.keybindmouse.studio"

echo ========================================================
echo   Keybind ^& Mouse Studio - Uninstaller
echo ========================================================
echo.
if exist "%DEST%" (
    rmdir /s /q "%DEST%"
    echo [OK] Removed: %DEST%
    echo      Restart After Effects to complete removal.
) else (
    echo [INFO] Keybind ^& Mouse Studio is not currently installed.
)
echo.
pause
