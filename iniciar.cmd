@echo off
setlocal
cd /d "%~dp0"
rem Usa Node.js local sin modificar la configuracion de Windows.
set "NODE_EXE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node.exe"
if "%~1"=="--check" (
  "%NODE_EXE%" --version
  exit /b
)
echo Iniciando Fellowship. Deja esta ventana abierta.
echo Cuando aparezca Ready, abre http://localhost:3000
"%NODE_EXE%" "%~dp0node_modules\next\dist\bin\next" dev --hostname 127.0.0.1
if errorlevel 1 pause
