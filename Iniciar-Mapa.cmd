@echo off
cd /d "%~dp0"
set "PATH=%CD%\.runtime;%PATH%"
node node_modules\next\dist\bin\next dev web --webpack --hostname localhost
pause
