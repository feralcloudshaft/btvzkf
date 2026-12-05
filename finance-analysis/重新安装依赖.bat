@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo Reinstall Python Dependencies
echo ========================================
echo.

if exist ".venv" (
    echo Removing old .venv ...
    rmdir /s /q ".venv"
)

call "%~dp0start.bat"
