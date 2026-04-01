@echo off
setlocal

cd /d "%~dp0"

set PORT=8000
set URL=http://127.0.0.1:%PORT%

py --version >nul 2>nul
if %errorlevel%==0 goto use_py

python --version >nul 2>nul
if %errorlevel%==0 goto use_python

node --version >nul 2>nul
if %errorlevel%==0 goto use_node

goto use_powershell

:use_py
set SERVER_CMD=py -m http.server %PORT% --bind 127.0.0.1
goto launch

:use_python
set SERVER_CMD=python -m http.server %PORT% --bind 127.0.0.1
goto launch

:use_node
set SERVER_CMD=node server.mjs --port %PORT%
goto launch

:use_powershell
set SERVER_CMD=powershell -NoExit -NoProfile -ExecutionPolicy Bypass -File "%CD%\serve-local.ps1" -Port %PORT%

:launch
echo Starting local web server in:
echo %CD%
echo.
echo Server command:
echo %SERVER_CMD%
echo.

start "Balance Motion Blocks Server" %SERVER_CMD%
timeout /t 2 /nobreak >nul

echo Opening %URL%
start "" "%URL%"

:end
endlocal
