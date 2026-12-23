@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
for %%N in (node.exe) do set "NODE_EXE=%%~$PATH:N"
call :check
if not errorlevel 1 goto start
for %%N in (
  "%ProgramFiles%\nodejs\node.exe"
  "%LOCALAPPDATA%\Programs\nodejs\node.exe"
  "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
) do (
  set "NODE_EXE=%%~fN"
  call :check
  if not errorlevel 1 goto start
)
echo Nao foi encontrado um Node.js compativel.
echo Instale o Node.js 24.12 ou superior em https://nodejs.org/
echo Depois, abra INICIAR.cmd novamente.
if /I not "%~1"=="teste" if /I not "%~1"=="configurar-discord" pause
exit /b 1

:check
if not defined NODE_EXE exit /b 1
if not exist "%NODE_EXE%" exit /b 1
"%NODE_EXE%" -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>24 || a===24 && b>=12 ? 0 : 1)"
exit /b %errorlevel%

:start
if /I "%~1"=="teste" (
  "%NODE_EXE%" src/cli.ts vila
) else if /I "%~1"=="preparar-voz" (
  "%NODE_EXE%" src/voiceCheck.ts --preparar
  if not errorlevel 0 goto fail
) else if /I "%~1"=="configurar-discord" (
  "%NODE_EXE%" src/cli.ts configurar-discord
) else if /I "%~1"=="discord" (
  "%NODE_EXE%" src/cli.ts discord
) else if /I "%~1"=="registrar" (
  "%NODE_EXE%" src/cli.ts registrar
) else if /I "%~1"=="restaurar" (
  "%NODE_EXE%" src/cli.ts restaurar "%~2" "%~3"
) else (
  "%NODE_EXE%" src/cli.ts mesa
)
if errorlevel 1 goto fail
exit /b 0
:fail
echo Verifique a mensagem acima. A inicializacao foi interrompida.
if /I not "%~1"=="teste" if /I not "%~1"=="configurar-discord" pause
exit /b 1
