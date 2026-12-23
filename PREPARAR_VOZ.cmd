@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
echo Preparar voz local. Baixa dependencias e o modelo Whisper sem pedir token.
echo O teste usa uma frase sintetica. Nao usa microfone nem entra no Discord.
set "BIN=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node"
if exist "%BIN%\node_modules\pnpm\bin\pnpm.cjs" if exist "%BIN%\bin\node.exe" (
  "%BIN%\bin\node.exe" "%BIN%\node_modules\pnpm\bin\pnpm.cjs" --dir voz install --store-dir "%CD%\voz\node_modules\.cache\store" --ignore-scripts --config.node-linker=hoisted --frozen-lockfile
  goto check
)
where pnpm.cmd >nul 2>nul
if errorlevel 1 (
  echo Instale pnpm 11 e tente novamente. A mesa por texto continua disponivel.
  pause
  exit /b 1
)
call pnpm.cmd --dir voz install --ignore-scripts --frozen-lockfile
:check
if errorlevel 1 (
  echo Falha ao instalar os pacotes de voz. Confira a rede e tente novamente.
  pause
  exit /b 1
)
call INICIAR.cmd preparar-voz
set "RESULT=%errorlevel%"
pause
exit /b %RESULT%
