@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
call INICIAR.cmd configurar-discord
set "RESULT=%errorlevel%"
pause
exit /b %RESULT%
