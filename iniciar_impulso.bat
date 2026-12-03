@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Impulso - Inicio
set "URL=http://localhost:8765"
echo.
echo === IMPULSO - INICIO ===
echo.

where docker >nul 2>&1
if errorlevel 1 (
  echo ERROR: Docker no esta instalado o no esta en PATH.
  echo Instala Docker Desktop y vuelve a ejecutar este archivo.
  goto :error
)
docker compose version >nul 2>&1
if errorlevel 1 (
  echo ERROR: Docker Compose no esta disponible.
  goto :error
)

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker no esta activo. Intentando abrir Docker Desktop...
  set "DOCKER_DESKTOP="
  if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" set "DOCKER_DESKTOP=%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
  if not defined DOCKER_DESKTOP if exist "%LocalAppData%\Programs\DockerDesktop\Docker Desktop.exe" set "DOCKER_DESKTOP=%LocalAppData%\Programs\DockerDesktop\Docker Desktop.exe"
  if not defined DOCKER_DESKTOP (
    echo No encuentro Docker Desktop. Abre Docker manualmente.
  ) else (
    start "" "%DOCKER_DESKTOP%"
  )
)
echo Esperando a Docker (maximo 120 segundos)...
set /a WAIT=0
:wait_docker
docker info >nul 2>&1
if not errorlevel 1 goto :docker_ready
if %WAIT% GEQ 120 (
  echo ERROR: Docker no ha arrancado a tiempo.
  goto :error
)
timeout /t 3 /nobreak >nul
set /a WAIT+=3
goto :wait_docker

:docker_ready
echo Docker disponible. Construyendo y arrancando Impulso...
docker compose up -d --build
if errorlevel 1 (
  echo ERROR: No se pudo iniciar Impulso.
  docker compose ps
  goto :error
)

echo Esperando a la web (maximo 90 segundos)...
set /a WAIT=0
:wait_web
curl.exe --fail --silent --max-time 2 "%URL%/api/health" >nul 2>&1
if not errorlevel 1 goto :ready
if %WAIT% GEQ 90 (
  echo ERROR: La web no responde.
  docker compose ps
  docker compose logs --tail 40
  goto :error
)
timeout /t 3 /nobreak >nul
set /a WAIT+=3
goto :wait_web

:ready
echo.
echo Impulso disponible en %URL%
start "" "%URL%"
echo Puedes cerrar esta ventana. El contenedor seguira activo.
exit /b 0

:error
echo.
echo Revisa los errores anteriores. No se han borrado datos.
pause
exit /b 1
