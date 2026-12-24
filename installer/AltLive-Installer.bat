@echo off
setlocal EnableExtensions
set "ALT_SCRIPT=%~dp0AltLive-Installer.ps1"
if not exist "%ALT_SCRIPT%" (
    echo Baixe AltLive-Installer.ps1 da mesma release e coloque ao lado deste BAT.
    pause
    exit /b 1
)
powershell.exe -NoProfile -File "%ALT_SCRIPT%" %*
set "ALT_EXIT=%ERRORLEVEL%"
if not "%ALT_EXIT%"=="0" pause
exit /b %ALT_EXIT%
