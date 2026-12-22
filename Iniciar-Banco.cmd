@echo off
setlocal
title Rota Acessivel - Banco de dados
cd /d "%~dp0" || exit /b 1
set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
echo Rota Acessivel - PostgreSQL, PostGIS e pgRouting
echo Verificando o Docker Desktop...
docker version --format "{{.Server.Os}}" | findstr /i "linux" >nul
if errorlevel 1 (
  echo Abra o Docker Desktop e aguarde o motor Linux iniciar. Depois tente novamente.
  pause
  exit /b 1
)
if not exist node_modules\pg\package.json (
  call npm.cmd ci
  if errorlevel 1 goto erro
)
echo Iniciando o banco local. O primeiro download pode levar alguns minutos.
node scripts\db.cjs
if errorlevel 1 goto erro
echo Banco configurado e teste concluido.
docker compose ps db
pause
exit /b 0
:erro
echo A configuracao nao terminou. Confira a mensagem acima.
pause
exit /b 1
