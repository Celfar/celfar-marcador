@echo off
rem Respaldo para usar el marcador en un Chrome suelto. El camino normal es pedirselo a Claude.
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node. Instalalo desde https://nodejs.org y volve a hacer doble clic.
  pause
  exit /b 1
)
start "Celfar Marcador" /min node "%~dp0src\index.js" --lang es
timeout /t 1 >nul
start "" http://localhost:8900/
