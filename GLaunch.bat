@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "EXE_PATH=%~dp0release\GLaunch-win32-x64\GLaunch.exe"

if exist "%EXE_PATH%" (
    start "" "%EXE_PATH%"
    exit /b 0
)

start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0"
exit /b 0
