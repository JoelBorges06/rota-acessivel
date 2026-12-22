@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PATH=%CD%\.runtime;%PATH%"
node node_modules\typescript\bin\tsc -p api || goto fail
cd api || goto fail
node dist\main.js
if not errorlevel 1 exit /b 0
:fail
echo Falha ao iniciar a API.
pause
exit /b 1
