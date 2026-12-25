@echo off
setlocal
title BootFrame Studio
cd /d "%~dp0.."

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 "%CD%\bootframe.py" --app %*
    goto :done
)

where python >nul 2>nul
if %errorlevel%==0 (
    python "%CD%\bootframe.py" --app %*
    goto :done
)

echo.
echo [ERROR] Python 3.10+ was not found in PATH.
echo Run scripts\install_windows.ps1 in PowerShell or install Python from https://www.python.org/downloads/
echo.
pause
exit /b 1

:done
if not %errorlevel%==0 (
    echo.
    echo [!] BootFrame Studio exited with error code %errorlevel%.
    pause
)
