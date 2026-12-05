@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

set "APP_PORT=5000"
set "VENV_PY=.venv\Scripts\python.exe"
set "MARKER=.venv\.deps_installed"

echo ========================================
echo Finance Analysis App - One Click Start
echo ========================================
echo.

if not exist "%VENV_PY%" goto INSTALL

"%VENV_PY%" -c "import flask, baostock" >nul 2>nul
if errorlevel 1 goto INSTALL

if exist "%MARKER%" goto RUN

:INSTALL
echo [1/2] Preparing Python virtual environment...
set "PY_CMD="
where py >nul 2>nul
if not errorlevel 1 set "PY_CMD=py -3"

if not defined PY_CMD (
    where python >nul 2>nul
    if not errorlevel 1 set "PY_CMD=python"
)

if not defined PY_CMD (
    echo [ERROR] Python was not found.
    echo Please install Python 3.8 or later first.
    echo Remember to check "Add Python to PATH".
    echo This project does NOT include the Python installer.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo Creating .venv ...
    %PY_CMD% -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
)

echo Upgrading pip ...
".venv\Scripts\python.exe" -m pip install --upgrade pip

echo Installing requirements ...
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
    echo [WARN] Default pip source failed. Trying Tsinghua mirror ...
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
)

if errorlevel 1 (
    echo [ERROR] Failed to install dependencies.
    echo Please check your network or Python version.
    pause
    exit /b 1
)

echo installed > "%MARKER%"

:RUN
echo.
echo [2/2] Starting application ...
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
set PORT=%APP_PORT%
echo Application URL: http://127.0.0.1:%APP_PORT%
echo If the browser does not open automatically, open this URL manually.
echo Close this window to stop the application.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:%APP_PORT%"
".venv\Scripts\python.exe" app.py

echo.
echo Application stopped.
pause
