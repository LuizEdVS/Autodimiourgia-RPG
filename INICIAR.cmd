@echo off
setlocal
cd /d "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Instale o Node.js 24.12 ou superior e abra este arquivo outra vez.
  pause
  exit /b 1
)
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>24 || a===24 && b>=12 ? 0 : 1)"
if errorlevel 1 (
  echo Atualize o Node.js para 24.12 ou superior.
  pause
  exit /b 1
)
node.exe src/cli.ts iniciar
if errorlevel 1 goto fail
node.exe src/cli.ts vila
if errorlevel 1 goto fail
echo Etapa 01 concluida. Nenhum acesso a rede.
if /I not "%~1"=="teste" pause
exit /b 0
:fail
echo Verifique a mensagem acima. A inicializacao foi interrompida.
if /I not "%~1"=="teste" pause
exit /b 1
