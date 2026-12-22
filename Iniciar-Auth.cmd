@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
docker compose start db || goto fail
node scripts\auth.cjs || goto fail
docker compose -f compose.yaml -f compose.auth.yaml up -d --no-deps --wait --wait-timeout 180 auth || goto fail
echo Supabase Auth iniciado na porta 9999.
pause
exit /b 0
:fail
echo Nao foi possivel iniciar o Supabase Auth. Confira o erro acima.
pause
exit /b 1
