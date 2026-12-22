@echo off
setlocal EnableExtensions

rem AltLive - atalho para baixar e executar o instalador PowerShell.
rem Basta dar dois cliques neste arquivo.

set "ALT_SCRIPT=%~dp0AltLive-Installer.ps1"
set "ALT_URL=https://raw.githubusercontent.com/1chard/AltLive/main/installer/AltLive-Installer.ps1"
set "ALT_TMP=%ALT_SCRIPT%.download-%RANDOM%-%RANDOM%.tmp"

echo.
echo   Baixando o instalador atual do AltLive...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $tmp = $env:ALT_TMP; $dest = $env:ALT_SCRIPT; try { Invoke-WebRequest -UseBasicParsing -Uri $env:ALT_URL -OutFile $tmp; if (-not (Test-Path -LiteralPath $tmp -PathType Leaf) -or (Get-Item -LiteralPath $tmp).Length -lt 1024) { throw 'download vazio ou curto' }; $content = [IO.File]::ReadAllText($tmp, [Text.Encoding]::UTF8); foreach ($marker in @('[CmdletBinding()]', 'param(', '1chard/AltLive')) { if (-not $content.Contains($marker)) { throw ('sentinela ausente: ' + $marker) } }; $tokens = $null; $errors = $null; [System.Management.Automation.Language.Parser]::ParseFile($tmp, [ref]$tokens, [ref]$errors) | Out-Null; if ($null -eq $errors -or $errors.Count -gt 0) { throw 'PS1 baixado com erro de sintaxe' }; if (Test-Path -LiteralPath $dest -PathType Leaf) { [IO.File]::Replace($tmp, $dest, $null, $true) } else { [IO.File]::Move($tmp, $dest) } } catch { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue; [Console]::Error.WriteLine($_.Exception.Message); exit 1 }"
if errorlevel 1 goto :download_failed
if not exist "%ALT_SCRIPT%" goto :download_failed

powershell -NoProfile -ExecutionPolicy Bypass -File "%ALT_SCRIPT%" %*
set "ALT_EXIT=%ERRORLEVEL%"
echo.
pause
exit /b %ALT_EXIT%

:download_failed
del /q "%ALT_TMP%" >nul 2>&1
echo.
echo   Nao consegui baixar o instalador atual do AltLive.
echo   Verifique sua conexao e tente novamente.
echo.
pause
exit /b 1
